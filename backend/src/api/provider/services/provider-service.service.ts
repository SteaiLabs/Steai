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

import { StellarAccountService } from '@/api/stellar/stellar-account.service';
import type { AllConfigType } from '@/config/config.type';
import { X402Service } from '@/libs/x402/x402.service';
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
    @InjectRepository(ProviderDomainEntity)
    private readonly domainRepository: Repository<ProviderDomainEntity>,
    private readonly stellarAccountService: StellarAccountService,
    private readonly x402Service: X402Service,
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  async create(
    userId: Uuid,
    reqDto: CreateServiceReqDto,
  ): Promise<ServiceResDto> {
    const input = this.toEntityInput(reqDto);
    await this.assertVerifiedEndpoint(userId, input.endpointUrl);

    const service = this.serviceRepository.create({
      userId,
      ...input,
      status: ServiceStatus.DRAFT,
      createdBy: userId,
      updatedBy: userId,
    });

    try {
      await this.serviceRepository.save(service);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A service with this slug already exists');
      }
      throw error;
    }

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
    const endpointUrl =
      (input.endpointUrl as string | undefined) ?? service.endpointUrl;
    await this.assertVerifiedEndpoint(userId, endpointUrl);

    Object.assign(service, input);
    service.updatedBy = userId;
    if (service.status === ServiceStatus.ACTIVE) {
      service.status = ServiceStatus.DRAFT;
    }

    try {
      await this.serviceRepository.save(service);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A service with this slug already exists');
      }
      throw error;
    }

    return this.toResponse(service);
  }

  async publish(userId: Uuid, id: Uuid): Promise<ServiceResDto> {
    const service = await this.getOwnedService(userId, id);
    await this.assertVerifiedEndpoint(userId, service.endpointUrl);
    await this.stellarAccountService.assertCanReceiveUsdc(service.payoutWallet);

    service.status = ServiceStatus.ACTIVE;
    service.updatedBy = userId;
    await this.serviceRepository.save(service);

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

  private async assertVerifiedEndpoint(
    userId: Uuid,
    endpointUrl: string,
  ): Promise<void> {
    try {
      const safeUrl = await assertSafeProviderUrl(endpointUrl, {
        allowInsecureLocalhost: this.x402Service.allowInsecureProviderUrls,
      });
      const host = normalizeProviderHost(safeUrl.host);
      const domain = await this.domainRepository.findOne({
        where: {
          userId,
          host,
          status: ProviderDomainStatus.VERIFIED,
        },
      });
      if (!domain) {
        throw new BadRequestException(
          'Endpoint host must be verified before creating or publishing a service',
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(errorMessage(error));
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
