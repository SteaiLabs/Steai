import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import { X402Service } from '@/infra/x402/x402.service';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Repository } from 'typeorm';
import { CatalogService } from './catalog.service';
import { CatalogQueryReqDto } from './dto/catalog-query.req.dto';

describe('Catalog search', () => {
  function setup() {
    const query = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
      getCount: jest.fn().mockResolvedValue(0),
    };
    const repository = {
      createQueryBuilder: jest.fn().mockReturnValue(query),
      findOne: jest.fn().mockResolvedValue(null),
    };
    const service = new CatalogService(
      repository as unknown as Repository<ServiceEntity>,
      {} as X402Service,
      {} as ConfigService,
    );
    return { query, repository, service };
  }
  it('uses literal escaped search and parameterized category with active scope', async () => {
    const { service, query } = setup();
    await service.findMany(
      plainToInstance(CatalogQueryReqDto, {
        q: 'a%_\\b',
        category: 'Search',
        page: 2,
        limit: 5,
      }),
    );
    expect(query.where).toHaveBeenCalledWith('service.status = :status', {
      status: ServiceStatus.ACTIVE,
    });
    expect(query.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('ILIKE :q'),
      { q: '%a\\%\\_\\\\b%' },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      'LOWER(service.category) = LOWER(:category)',
      { category: 'Search' },
    );
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(query.take).toHaveBeenCalledWith(5);
  });
  it('omits empty filters and excludes unavailable detail', async () => {
    const { service, query, repository } = setup();
    await service.findMany(new CatalogQueryReqDto());
    expect(query.andWhere).not.toHaveBeenCalled();
    await expect(service.findOne('draft')).rejects.toThrow('Service not found');
    expect(repository.findOne).toHaveBeenCalledWith({
      where: { slug: 'draft', status: ServiceStatus.ACTIVE },
    });
  });
  it('trims strings and bounds paging/search', async () => {
    expect(plainToInstance(CatalogQueryReqDto, { q: ' x ' }).q).toBe('x');
    for (const input of [
      { limit: 101 },
      { limit: 0 },
      { page: 0 },
      { q: 'x'.repeat(201) },
      { category: 'x'.repeat(51) },
    ]) {
      expect(
        (await validate(plainToInstance(CatalogQueryReqDto, input))).length,
      ).toBeGreaterThan(0);
    }
  });
});
