import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { PaymentRequirements } from '@x402/core/types';
import { Repository } from 'typeorm';

import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import type { AllConfigType } from '@/config/config.type';
import { buildDiscoveredResource } from '@/infra/x402/bazaar';
import { X402Service } from '@/infra/x402/x402.service';
import { DiscoveryQueryReqDto } from './dto/discovery-query.req.dto';

@Injectable()
export class DiscoveryService {
  constructor(
    @InjectRepository(ServiceEntity)
    private readonly services: Repository<ServiceEntity>,
    private readonly x402: X402Service,
    private readonly config: ConfigService<AllConfigType>,
  ) {}

  async resources({ type, limit, offset }: DiscoveryQueryReqDto) {
    const empty = {
      x402Version: 2 as const,
      items: [],
      pagination: { limit, offset, total: 0 },
    };
    if (type && type !== 'http') return empty;
    if (!this.x402.isAvailable()) {
      throw new ServiceUnavailableException('Payment service unavailable');
    }

    const [services, total] = await this.services.findAndCount({
      where: { status: ServiceStatus.ACTIVE },
      order: { slug: 'ASC', id: 'ASC' },
      skip: offset,
      take: limit,
    });
    const appUrl = this.config.get('app.url', { infer: true }) ?? '';
    // Reuse requirements for equal prices within this response, never cache
    // across requests (price/fee/facilitator settings can change).
    const requirements = new Map<string, Promise<PaymentRequirements[]>>();
    const items = await Promise.all(
      services.map(async (service) => {
        const price = BigInt(service.priceAmount);
        const amount = (price + this.x402.calculateFee(price)).toString();
        if (!requirements.has(amount)) {
          requirements.set(amount, this.x402.buildRequirements(amount));
        }
        return buildDiscoveredResource(
          service,
          appUrl,
          await requirements.get(amount)!,
        );
      }),
    );
    return {
      x402Version: 2 as const,
      items,
      pagination: { limit, offset, total },
    };
  }
}
