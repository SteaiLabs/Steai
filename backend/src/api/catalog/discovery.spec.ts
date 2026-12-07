import { ServiceUnavailableException, VERSION_NEUTRAL } from '@nestjs/common';
import { PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Repository } from 'typeorm';

import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import { X402Service } from '@/infra/x402/x402.service';
import { DiscoveryController } from './discovery.controller';
import { DiscoveryService } from './discovery.service';
import { DiscoveryQueryReqDto } from './dto/discovery-query.req.dto';

function setup() {
  const row = new ServiceEntity({
    slug: 'echo',
    priceAmount: '100001',
    updatedAt: new Date('2026-11-03T00:00:00Z'),
    inputFormat: { message: 'hello' },
    outputFormat: { echoed: 'hello' },
  });
  const repo = { findAndCount: jest.fn().mockResolvedValue([[row], 3]) };
  const x402 = {
    isAvailable: jest.fn().mockReturnValue(true),
    calculateFee: jest.fn((price: bigint) => (price * 1000n + 9999n) / 10000n),
    buildRequirements: jest.fn(async (amount: string) => [
      {
        scheme: 'exact',
        network: 'stellar:testnet',
        amount,
        asset: 'CUSDC',
        payTo: 'GTREASURY',
        maxTimeoutSeconds: 120,
        extra: { areFeesSponsored: true },
      },
    ]),
  };
  const service = new DiscoveryService(
    repo as unknown as Repository<ServiceEntity>,
    x402 as unknown as X402Service,
    { get: () => 'https://gateway.example/' } as unknown as ConfigService,
  );
  return {
    service,
    repo,
    x402,
    row,
    controller: new DiscoveryController(service),
  };
}

describe('Bazaar discovery', () => {
  it('has an unversioned public resources path', () => {
    expect(Reflect.getMetadata(PATH_METADATA, DiscoveryController)).toBe(
      'discovery',
    );
    expect(Reflect.getMetadata(VERSION_METADATA, DiscoveryController)).toBe(
      VERSION_NEUTRAL,
    );
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        DiscoveryController.prototype.resources,
      ),
    ).toBe('resources');
    expect(
      Reflect.getMetadata('isPublic', DiscoveryController.prototype.resources),
    ).toBe(true);
  });

  it('uses active non-deleted scope, deterministic offset paging and actual total fee', async () => {
    const { controller, repo, x402 } = setup();
    const query = plainToInstance(DiscoveryQueryReqDto, {
      type: 'http',
      limit: '2',
      offset: '1',
    });
    const result = await controller.resources(query);
    expect(repo.findAndCount).toHaveBeenCalledWith({
      where: { status: ServiceStatus.ACTIVE },
      order: { slug: 'ASC', id: 'ASC' },
      skip: 1,
      take: 2,
    });
    expect(result.x402Version).toBe(2);
    expect(result.pagination).toEqual({ limit: 2, offset: 1, total: 3 });
    expect(result.items[0].resource).toBe(
      'https://gateway.example/v1/gateway/services/echo/call',
    );
    expect(x402.buildRequirements).toHaveBeenCalledWith('110002');
    expect(result.items[0].accepts[0].extra.areFeesSponsored).toBe(true);
  });

  it('returns empty results for an unsupported transport', async () => {
    const { service, repo, x402 } = setup();
    expect(
      await service.resources(
        plainToInstance(DiscoveryQueryReqDto, { type: 'mcp' }),
      ),
    ).toEqual({
      x402Version: 2,
      items: [],
      pagination: { limit: 20, offset: 0, total: 0 },
    });
    expect(repo.findAndCount).not.toHaveBeenCalled();
    expect(x402.buildRequirements).not.toHaveBeenCalled();
  });

  it('preserves total count past the last page, with no requirement calls', async () => {
    const { service, repo, x402 } = setup();
    repo.findAndCount.mockResolvedValue([[], 3]);
    const result = await service.resources(
      plainToInstance(DiscoveryQueryReqDto, { offset: 50 }),
    );
    expect(result.items).toEqual([]);
    expect(result.pagination).toEqual({ limit: 20, offset: 50, total: 3 });
    expect(x402.buildRequirements).not.toHaveBeenCalled();
  });

  it('fails closed if facilitator initialization or requirement building is unavailable', async () => {
    const { service, x402, repo } = setup();
    x402.isAvailable.mockReturnValue(false);
    await expect(
      service.resources(new DiscoveryQueryReqDto()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repo.findAndCount).not.toHaveBeenCalled();
    x402.isAvailable.mockReturnValue(true);
    x402.buildRequirements.mockRejectedValue(new ServiceUnavailableException());
    await expect(
      service.resources(new DiscoveryQueryReqDto()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('shares requirements for matching prices only within one request', async () => {
    const { service, repo, x402, row } = setup();
    repo.findAndCount.mockResolvedValue([[row, { ...row, slug: 'second' }], 2]);
    expect(
      (await service.resources(new DiscoveryQueryReqDto())).items,
    ).toHaveLength(2);
    expect(x402.buildRequirements).toHaveBeenCalledTimes(1);
    await service.resources(new DiscoveryQueryReqDto());
    expect(x402.buildRequirements).toHaveBeenCalledTimes(2);
  });

  it('validates and transforms the standard Bazaar query', async () => {
    const defaults = plainToInstance(DiscoveryQueryReqDto, {});
    expect(await validate(defaults)).toEqual([]);
    expect(defaults).toEqual({ limit: 20, offset: 0 });
    for (const input of [
      { limit: 0 },
      { limit: 101 },
      { limit: 'abc' },
      { limit: 1.1 },
      { limit: null },
      { offset: -1 },
      { offset: 1.5 },
      { offset: Number.MAX_SAFE_INTEGER + 1 },
      { type: ['http', 'mcp'] },
      { limit: ['1', '2'] },
      { type: 'x'.repeat(33) },
    ]) {
      expect(
        (await validate(plainToInstance(DiscoveryQueryReqDto, input))).length,
      ).toBeGreaterThan(0);
    }
  });
});
