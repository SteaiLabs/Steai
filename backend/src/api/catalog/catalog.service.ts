import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { paginate } from '@/utils/offset-pagination';
import { atomicToDecimal } from '@/utils/stellar-amount';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { Repository } from 'typeorm';
import { buildCatalogOpenApi } from './catalog-openapi';
import {
  catalogStats,
  emptyCatalogStats,
  type CatalogStats,
} from './catalog-stats';
import { CatalogQueryReqDto } from './dto/catalog-query.req.dto';

import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import type { AllConfigType } from '@/config/config.type';
import { X402Service } from '@/infra/x402/x402.service';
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
    reqDto: CatalogQueryReqDto,
  ): Promise<OffsetPaginatedDto<ServiceCatalogResDto>> {
    const query = this.serviceRepository
      .createQueryBuilder('service')
      .where('service.status = :status', { status: ServiceStatus.ACTIVE })
      .orderBy('service.createdAt', 'DESC')
      .addOrderBy('service.id', 'DESC');
    if (reqDto.q) {
      const q = '%' + reqDto.q.replace(/[\\%_]/g, '\\$&') + '%';
      query.andWhere(
        '(service.name ILIKE :q OR service.slug ILIKE :q OR service.description ILIKE :q OR service.category ILIKE :q)',
        { q },
      );
    }
    if (reqDto.category) {
      query.andWhere('LOWER(service.category) = LOWER(:category)', {
        category: reqDto.category,
      });
    }
    const [services, metaDto] = await paginate(query, reqDto, {
      skipCount: false,
      takeAll: false,
    });

    const stats = await this.statsFor(services.map((service) => service.id));
    return new OffsetPaginatedDto(
      services.map((service) =>
        this.toResponse(service, stats.get(service.id)),
      ),
      metaDto,
    );
  }

  async openapi() {
    const services = await this.serviceRepository.find({
      where: { status: ServiceStatus.ACTIVE },
      order: { slug: 'ASC' },
    });
    return buildCatalogOpenApi(
      services.map((service) => this.toResponse(service)),
      this.configService.get('app.url', { infer: true }) ?? '',
    );
  }

  async categories(): Promise<{ category: string; count: number }[]> {
    const rows = await this.serviceRepository
      .createQueryBuilder('service')
      .select('LOWER(service.category)', 'category')
      .addSelect('COUNT(*)', 'count')
      .where('service.status = :status', { status: ServiceStatus.ACTIVE })
      .andWhere("service.category <> ''")
      .groupBy('LOWER(service.category)')
      .orderBy('LOWER(service.category)', 'ASC')
      .getRawMany<{ category: string; count: string }>();
    return rows.map((row) => ({
      category: row.category,
      count: Number(row.count),
    }));
  }

  async findOne(slug: string): Promise<ServiceCatalogResDto> {
    const service = await this.serviceRepository.findOne({
      where: { slug, status: ServiceStatus.ACTIVE },
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    const stats = await this.statsFor([service.id]);
    return this.toResponse(service, stats.get(service.id));
  }

  private async statsFor(ids: string[]) {
    if (!ids.length) return new Map<string, CatalogStats>();
    return catalogStats(
      this.serviceRepository.manager.getRepository(ServiceRequestEntity),
      ids,
    );
  }

  private toResponse(
    service: ServiceEntity,
    stats = emptyCatalogStats(),
  ): ServiceCatalogResDto {
    const providerAmount = BigInt(service.priceAmount);
    const feeAmount = this.x402Service.calculateFee(providerAmount);
    const totalAmount = providerAmount + feeAmount;
    const appUrl = this.configService.get('app.url', { infer: true }) ?? '';

    return plainToInstance(ServiceCatalogResDto, {
      network: this.x402Service.network,
      asset: 'USDC',
      updatedAt: service.updatedAt.toISOString(),
      stats,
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
