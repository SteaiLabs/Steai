import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { X402Service } from '@/infra/x402/x402.service';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { CatalogFormatsController } from './catalog-formats.controller';
import { CatalogService } from './catalog.service';

describe('Catalog categories', () => {
  it('returns normalized active-only counts', async () => {
    const query = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue([{ category: 'search', count: '2' }]),
    };
    const service = new CatalogService(
      {
        createQueryBuilder: () => query,
      } as unknown as Repository<ServiceEntity>,
      {} as X402Service,
      {} as ConfigService,
    );
    expect(await new CatalogFormatsController(service).categories()).toEqual([
      { category: 'search', count: 2 },
    ]);
    expect(query.where).toHaveBeenCalledWith('service.status = :status', {
      status: 1,
    });
    expect(query.groupBy).toHaveBeenCalledWith('LOWER(service.category)');
  });
});
