import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { Repository } from 'typeorm';
import { catalogStats, emptyCatalogStats } from './catalog-stats';

describe('catalogStats', () => {
  it('does no query for an empty page', async () => {
    expect(
      await catalogStats({} as Repository<ServiceRequestEntity>, []),
    ).toEqual(new Map());
    expect(emptyCatalogStats()).toEqual({
      successfulCalls30d: 0,
      successRate30d: null,
      lastSuccessAt: null,
    });
  });
  it('groups only completed requests in the window, excludes unknowns and returns percentages', async () => {
    const query = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setParameter: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        {
          serviceId: 'a',
          successes: '2',
          completed: '3',
          lastSuccessAt: '2026-01-30T00:00:00Z',
        },
        { serviceId: 'b', successes: '0', completed: '1', lastSuccessAt: null },
      ]),
    };
    const stats = await catalogStats(
      {
        createQueryBuilder: () => query,
      } as unknown as Repository<ServiceRequestEntity>,
      ['a', 'b'],
      new Date('2026-01-31T00:00:00Z'),
    );
    expect(stats.get('a')).toEqual({
      successfulCalls30d: 2,
      successRate30d: 66.67,
      lastSuccessAt: '2026-01-30T00:00:00.000Z',
    });
    expect(stats.get('b')?.successRate30d).toBe(0);
    expect(query.andWhere).toHaveBeenCalledWith(
      'request.status IN (:...completedStatuses)',
      { completedStatuses: [3, 4, 8] },
    );
    expect(query.andWhere).toHaveBeenCalledWith('request.createdAt >= :since', {
      since: new Date('2026-01-01T00:00:00Z'),
    });
    expect(query.where).toHaveBeenCalledWith('request.serviceId IN (:...ids)', {
      ids: ['a', 'b'],
    });
  });
});
