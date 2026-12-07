import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { Uuid } from '@/common/types/common.type';
import { paginate } from '@/utils/offset-pagination';
import {
  assertSafeProviderUrl,
  normalizeProviderHost,
} from '@/utils/provider-url';
import { atomicToDecimal, decimalToAtomic } from '@/utils/stellar-amount';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { QueryFailedError, Repository } from 'typeorm';

import { NetworkAccountService } from '@/api/network/network-account.service';
import type { AllConfigType } from '@/config/config.type';
import { X402Service } from '@/infra/x402/x402.service';
import {
  ProviderDomainEntity,
  ProviderDomainStatus,
} from '../entities/provider-domain.entity';
import { ServiceEntity, ServiceStatus } from '../entities/service.entity';
import { CreateServiceReqDto } from './dto/create-service.req.dto';
import { ServiceResDto } from './dto/service.res.dto';
import { UpdateServiceReqDto } from './dto/update-service.req.dto';

@Injectable()
export class ProviderServiceService {
  constructor(
    @InjectRepository(ServiceEntity)
    private readonly serviceRepository: Repository<ServiceEntity>,
    private readonly networkAccountService: NetworkAccountService,
    private readonly x402Service: X402Service,
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  async create(
    userId: Uuid,
    reqDto: CreateServiceReqDto,
  ): Promise<ServiceResDto> {
    const input = this.toEntityInput(reqDto);

    const service = this.serviceRepository.create({
      userId,
      ...input,
      status: ServiceStatus.DRAFT,
      createdBy: userId,
      updatedBy: userId,
    });

    await this.saveOnVerifiedHost(service);
    return this.toResponse(service);
  }

  async findMany(
    userId: Uuid,
    reqDto: PageOptionsDto,
  ): Promise<OffsetPaginatedDto<ServiceResDto>> {
    const query = this.serviceRepository
      .createQueryBuilder('service')
      .where('service.userId = :userId', { userId })
      .orderBy('service.createdAt', 'DESC');
    const [services, metaDto] = await paginate(query, reqDto, {
      skipCount: false,
      takeAll: false,
    });

    return new OffsetPaginatedDto(
      services.map((service) => this.toResponse(service)),
      metaDto,
    );
  }

  async findOne(userId: Uuid, id: Uuid): Promise<ServiceResDto> {
    const service = await this.getOwnedService(userId, id);
    return this.toResponse(service);
  }

  async update(
    userId: Uuid,
    id: Uuid,
    reqDto: UpdateServiceReqDto,
  ): Promise<ServiceResDto> {
    const service = await this.getOwnedService(userId, id);
    const input = this.toPartialEntityInput(reqDto);
    Object.assign(service, input);
    service.updatedBy = userId;
    if (service.status === ServiceStatus.ACTIVE) {
      service.status = ServiceStatus.DRAFT;
    }
    await this.saveOnVerifiedHost(service);
    return this.toResponse(service);
  }

  async remove(userId: Uuid, id: Uuid): Promise<void> {
    const service = await this.getOwnedService(userId, id);
    service.updatedBy = userId;
    await this.serviceRepository.softRemove(service);
  }

  async publish(userId: Uuid, id: Uuid): Promise<ServiceResDto> {
    const service = await this.getOwnedService(userId, id);
    await this.networkAccountService.assertCanReceiveUsdc(service.payoutWallet);

    service.status = ServiceStatus.ACTIVE;
    service.updatedBy = userId;
    await this.saveOnVerifiedHost(service);

    return this.toResponse(service);
  }

  toResponse(service: ServiceEntity, includeCallUrl = true): ServiceResDto {
    const providerAmount = BigInt(service.priceAmount);
    const feeAmount = this.x402Service.calculateFee(providerAmount);
    const totalAmount = providerAmount + feeAmount;
    const appUrl = this.configService.get('app.url', { infer: true }) ?? '';
    const callUrl = includeCallUrl
      ? `${appUrl.replace(/\/+$/, '')}/v1/gateway/services/${encodeURIComponent(service.slug)}/call`
      : null;

    return plainToInstance(ServiceResDto, {
      ...service,
      price: atomicToDecimal(service.priceAmount),
      fee: atomicToDecimal(feeAmount.toString()),
      totalPrice: atomicToDecimal(totalAmount.toString()),
      callUrl,
    });
  }

  private async getOwnedService(
    userId: Uuid,
    id: Uuid,
  ): Promise<ServiceEntity> {
    const service = await this.serviceRepository.findOne({
      where: { id, userId },
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return service;
  }

  private async saveOnVerifiedHost(service: ServiceEntity): Promise<void> {
    let host: string;
    try {
      const url = await assertSafeProviderUrl(service.endpointUrl, {
        allowInsecureLocalhost: this.x402Service.allowInsecureProviderUrls,
      });
      host = normalizeProviderHost(url.host);
    } catch (error) {
      throw new BadRequestException(errorMessage(error));
    }

    try {
      await this.serviceRepository.manager.transaction(async (manager) => {
        // Keep the verification valid until the service write commits. Domain
        // deletion takes the conflicting write lock before checking for users.
        const domain = await manager.findOne(ProviderDomainEntity, {
          select: { id: true },
          where: {
            userId: service.userId,
            host,
            status: ProviderDomainStatus.VERIFIED,
          },
          lock: { mode: 'pessimistic_read' },
        });
        if (!domain)
          throw new BadRequestException(
            'Endpoint host must be verified before creating or publishing a service',
          );
        if (service.id) {
          const live = await manager.findOne(ServiceEntity, {
            select: { id: true },
            where: { id: service.id, userId: service.userId },
            lock: { mode: 'pessimistic_write' },
          });
          if (!live) throw new NotFoundException('Service not found');
        }
        await manager.save(service);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A service with this slug already exists');
      }
      throw error;
    }
  }

  private toEntityInput(reqDto: CreateServiceReqDto) {
    let priceAmount: string;
    try {
      priceAmount = decimalToAtomic(reqDto.price);
    } catch (error) {
      throw new BadRequestException(errorMessage(error));
    }
    if (BigInt(priceAmount) <= 0n) {
      throw new BadRequestException('Service price must be greater than zero');
    }

    return {
      slug: reqDto.slug,
      name: reqDto.name,
      description: reqDto.description ?? '',
      category: reqDto.category ?? '',
      inputFormat: reqDto.inputFormat ?? {},
      outputFormat: reqDto.outputFormat ?? {},
      endpointUrl: reqDto.endpointUrl,
      priceAmount,
      payoutWallet: reqDto.payoutWallet,
      timeoutMs: reqDto.timeoutMs ?? 30_000,
    };
  }

  private toPartialEntityInput(reqDto: UpdateServiceReqDto) {
    const input = { ...reqDto } as Partial<CreateServiceReqDto>;
    const result: Record<string, unknown> = {};
    if (input.slug !== undefined) result.slug = input.slug;
    if (input.name !== undefined) result.name = input.name;
    if (input.description !== undefined) result.description = input.description;
    if (input.category !== undefined) result.category = input.category;
    if (input.inputFormat !== undefined) result.inputFormat = input.inputFormat;
    if (input.outputFormat !== undefined)
      result.outputFormat = input.outputFormat;
    if (input.endpointUrl !== undefined) result.endpointUrl = input.endpointUrl;
    if (input.payoutWallet !== undefined)
      result.payoutWallet = input.payoutWallet;
    if (input.timeoutMs !== undefined) result.timeoutMs = input.timeoutMs;
    if (input.price !== undefined) {
      try {
        result.priceAmount = decimalToAtomic(input.price);
      } catch (error) {
        throw new BadRequestException(errorMessage(error));
      }
      if (BigInt(result.priceAmount as string) <= 0n) {
        throw new BadRequestException(
          'Service price must be greater than zero',
        );
      }
    }
    return result;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError && error.driverError?.code === '23505'
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Invalid service data';
}
