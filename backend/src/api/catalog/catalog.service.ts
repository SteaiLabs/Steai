import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { paginate } from '@/utils/offset-pagination';
import { atomicToDecimal } from '@/utils/stellar-amount';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { Repository } from 'typeorm';

import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import type { AllConfigType } from '@/config/config.type';
import { X402Service } from '@/libs/x402/x402.service';
import { ServiceCatalogResDto } from './dto/service-catalog.res.dto';

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(ServiceEntity)
    private readonly serviceRepository: Repository<ServiceEntity>,
    private readonly x402Service: X402Service,
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  async findMany(
    reqDto: PageOptionsDto,
  ): Promise<OffsetPaginatedDto<ServiceCatalogResDto>> {
    const query = this.serviceRepository
      .createQueryBuilder('service')
      .where('service.status = :status', { status: ServiceStatus.ACTIVE })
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

  async findOne(slug: string): Promise<ServiceCatalogResDto> {
    const service = await this.serviceRepository.findOne({
      where: { slug, status: ServiceStatus.ACTIVE },
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return this.toResponse(service);
  }

  private toResponse(service: ServiceEntity): ServiceCatalogResDto {
    const providerAmount = BigInt(service.priceAmount);
    const feeAmount = this.x402Service.calculateFee(providerAmount);
    const totalAmount = providerAmount + feeAmount;
    const appUrl = this.configService.get('app.url', { infer: true }) ?? '';

    return plainToInstance(ServiceCatalogResDto, {
      id: service.id,
      slug: service.slug,
      name: service.name,
      description: service.description,
      category: service.category,
      inputFormat: service.inputFormat,
      outputFormat: service.outputFormat,
      price: atomicToDecimal(service.priceAmount),
      fee: atomicToDecimal(feeAmount.toString()),
      totalPrice: atomicToDecimal(totalAmount.toString()),
      callUrl: `${appUrl.replace(/\/+$/, '')}/v1/gateway/services/${encodeURIComponent(service.slug)}/call`,
    });
  }
}
