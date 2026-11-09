import {
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import { Repository } from 'typeorm';

export interface CatalogStats {
  successfulCalls30d: number;
  successRate30d: number | null;
  lastSuccessAt: string | null;
}
export const emptyCatalogStats = (): CatalogStats => ({
  successfulCalls30d: 0,
  successRate30d: null,
  lastSuccessAt: null,
});

/** One aggregate for a page; unresolved payments are not scored as failures. */
export async function catalogStats(
  repository: Repository<ServiceRequestEntity>,
  ids: string[],
  now = new Date(),
): Promise<Map<string, CatalogStats>> {
  if (!ids.length) return new Map();
  const rows = await repository
    .createQueryBuilder('request')
    .select('request.serviceId', 'serviceId')
    .addSelect('COUNT(*) FILTER (WHERE request.status = :settled)', 'successes')
    .addSelect('COUNT(*)', 'completed')
    .addSelect(
      'MAX(request.settledAt) FILTER (WHERE request.status = :settled)',
      'lastSuccessAt',
    )
    .where('request.serviceId IN (:...ids)', { ids })
    .andWhere('request.createdAt >= :since', {
      since: new Date(now.getTime() - 30 * 86400000),
    })
    .andWhere('request.status IN (:...completedStatuses)', {
      completedStatuses: [
        ServiceRequestStatus.SETTLED,
        ServiceRequestStatus.PROVIDER_FAILED,
        ServiceRequestStatus.PROVIDER_TIMEOUT,
      ],
    })
    .setParameter('settled', ServiceRequestStatus.SETTLED)
    .groupBy('request.serviceId')
    .getRawMany<{
      serviceId: string;
      successes: string;
      completed: string;
      lastSuccessAt: Date | string | null;
    }>();
  return new Map(
    rows.map((row) => [
      row.serviceId,
      {
        successfulCalls30d: Number(row.successes),
        successRate30d: Number(row.completed)
          ? Math.round(
              (Number(row.successes) / Number(row.completed)) * 10000,
            ) / 100
          : null,
        lastSuccessAt: row.lastSuccessAt
          ? new Date(row.lastSuccessAt).toISOString()
          : null,
      },
    ]),
  );
}
