import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { Repository } from 'typeorm';

import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import { Order } from '@/constants/app.constant';
import { paginate } from '@/utils/offset-pagination';
import { atomicToDecimal } from '@/utils/stellar-amount';
import type { EarningsPageReqDto } from './dto/earnings-page.req.dto';
import { EarningsPayoutResDto } from './dto/earnings-payout.res.dto';
import { EarningsRequestResDto } from './dto/earnings-request.res.dto';
import { EarningsSummaryResDto } from './dto/earnings-summary.res.dto';
import {
  earningsStatus,
  EarningsStatus,
  type EarningsEvidence,
} from './earnings.state';
import { PayoutEntity } from './entities/payout.entity';

const BUCKETS = {
  [EarningsStatus.UNVERIFIED]: 'unverified',
  [EarningsStatus.PENDING]: 'pending',
  [EarningsStatus.IN_PAYOUT]: 'inPayout',
  [EarningsStatus.PAID]: 'paid',
  [EarningsStatus.UNRESOLVED]: 'unresolved',
  [EarningsStatus.NOT_PAYABLE]: 'notPayable',
} as const;
type Aggregate = EarningsEvidence & { amount: string; requestCount: string };

@Injectable()
export class EarningsService {
  constructor(
    @InjectRepository(ServiceRequestEntity)
    private readonly requests: Repository<ServiceRequestEntity>,
    @InjectRepository(PayoutEntity)
    private readonly payouts: Repository<PayoutEntity>,
    private readonly config: ConfigService<AllConfigType>,
  ) {}

  async summary(providerUserId: Uuid): Promise<EarningsSummaryResDto> {
    // Group by evidence, not by individual receipts: bounded result size and
    // PostgreSQL numeric SUM + BigInt preserve precision across many bigints.
    const groups = await this.ownedRequests(providerUserId)
      .select('request.status', 'status')
      .addSelect('request.reconciliationStatus', 'reconciliationStatus')
      .addSelect('request.payoutId IS NOT NULL', 'hasPayout')
      .addSelect('payout.status', 'payoutStatus')
      .addSelect('batch.status', 'batchStatus')
      .addSelect('batch.reconciliationStatus', 'batchReconciliationStatus')
      .addSelect('SUM(request.providerAmount)::text', 'amount')
      .addSelect('COUNT(*)::text', 'requestCount')
      .groupBy('request.status')
      .addGroupBy('request.reconciliationStatus')
      .addGroupBy('request.payoutId IS NOT NULL')
      .addGroupBy('payout.status')
      .addGroupBy('batch.status')
      .addGroupBy('batch.reconciliationStatus')
      .getRawMany<Aggregate>();

    const totals = new Map<EarningsStatus, { amount: bigint; count: bigint }>();
    for (const group of groups) {
      const status = earningsStatus(group);
      const total = totals.get(status) ?? { amount: 0n, count: 0n };
      total.amount += BigInt(group.amount);
      total.count += BigInt(group.requestCount);
      totals.set(status, total);
    }
    const buckets = Object.fromEntries(
      Object.entries(BUCKETS).map(([status, name]) => {
        const total = totals.get(Number(status)) ?? { amount: 0n, count: 0n };
        if (total.count > BigInt(Number.MAX_SAFE_INTEGER)) {
          throw new RangeError(
            'Earnings request count exceeds safe integer range',
          );
        }
        return [
          name,
          {
            amount: atomicToDecimal(total.amount.toString()),
            requestCount: Number(total.count),
          },
        ];
      }),
    );
    return plainToInstance(EarningsSummaryResDto, {
      ...buckets,
      payoutsEnabled: this.config.getOrThrow('payout.enabled', { infer: true }),
      payoutIntervalMs: this.config.getOrThrow('payout.intervalMs', {
        infer: true,
      }),
      // An interval does not establish the scheduler's next actual execution.
      nextScheduledAt: null,
    });
  }

  async findRequests(
    providerUserId: Uuid,
    reqDto: EarningsPageReqDto,
  ): Promise<OffsetPaginatedDto<EarningsRequestResDto>> {
    const order = reqDto.order ?? Order.DESC;
    const query = this.ownedRequests(providerUserId)
      // withDeleted must precede the join so historical names remain visible.
      // Never constrain service.userId: ownership is the admission snapshot.
      .withDeleted()
      .leftJoin('request.service', 'service')
      .select([
        'request.id',
        'request.requestId',
        'request.serviceId',
        'request.providerAmount',
        'request.feeAmount',
        'request.totalAmount',
        'request.status',
        'request.reconciliationStatus',
        'request.payoutId',
        'request.txHash',
        'request.createdAt',
        'request.settledAt',
        'service.id',
        'service.name',
        'payout.id',
        'payout.status',
        'batch.id',
        'batch.status',
        'batch.reconciliationStatus',
      ])
      .orderBy('request.createdAt', order)
      .addOrderBy('request.id', order);
    const [rows, pagination] = await paginate(query, reqDto, {
      skipCount: false,
      takeAll: false,
    });
    return new OffsetPaginatedDto(
      rows.map((row) =>
        plainToInstance(EarningsRequestResDto, {
          id: row.id,
          requestId: row.requestId,
          serviceId: row.serviceId,
          serviceName: row.service?.name ?? null,
          providerAmount: atomicToDecimal(row.providerAmount),
          feeAmount: atomicToDecimal(row.feeAmount),
          totalAmount: atomicToDecimal(row.totalAmount),
          status: row.status,
          reconciliationStatus: row.reconciliationStatus,
          earningsStatus: earningsStatus({
            status: row.status,
            reconciliationStatus: row.reconciliationStatus,
            hasPayout: row.payoutId != null,
            payoutStatus: row.payout?.status ?? null,
            batchStatus: row.payout?.batch?.status ?? null,
            batchReconciliationStatus:
              row.payout?.batch?.reconciliationStatus ?? null,
          }),
          // Do not disclose even an ID from a corrupt cross-provider association.
          payoutId: row.payout?.id ?? null,
          txHash: row.txHash ?? null,
          createdAt: row.createdAt,
          settledAt: row.settledAt ?? null,
        }),
      ),
      pagination,
    );
  }

  async findPayouts(
    providerUserId: Uuid,
    reqDto: EarningsPageReqDto,
  ): Promise<OffsetPaginatedDto<EarningsPayoutResDto>> {
    const order = reqDto.order ?? Order.DESC;
    const query = this.payouts
      .createQueryBuilder('payout')
      .leftJoin('payout.batch', 'batch')
      .select([
        'payout.id',
        'payout.batchId',
        'payout.payoutWallet',
        'payout.amount',
        'payout.requestCount',
        'payout.status',
        'payout.createdAt',
        'batch.id',
        'batch.status',
        'batch.trigger',
        'batch.network',
        'batch.txHash',
        'batch.reconciliationStatus',
        'batch.submittedAt',
        'batch.confirmedAt',
      ])
      .where('payout.providerUserId = :providerUserId', { providerUserId })
      .orderBy('payout.createdAt', order)
      .addOrderBy('payout.id', order);
    const [rows, pagination] = await paginate(query, reqDto, {
      skipCount: false,
      takeAll: false,
    });
    return new OffsetPaginatedDto(
      rows.map((row) =>
        plainToInstance(EarningsPayoutResDto, {
          id: row.id,
          batchId: row.batchId,
          payoutWallet: row.payoutWallet,
          amount: atomicToDecimal(row.amount),
          requestCount: row.requestCount,
          status: row.status,
          createdAt: row.createdAt,
          batch: row.batch
            ? {
                status: row.batch.status,
                trigger: row.batch.trigger,
                network: row.batch.network,
                txHash: row.batch.txHash ?? null,
                reconciliationStatus: row.batch.reconciliationStatus,
                submittedAt: row.batch.submittedAt ?? null,
                confirmedAt: row.batch.confirmedAt ?? null,
              }
            : null,
        }),
      ),
      pagination,
    );
  }

  private ownedRequests(providerUserId: Uuid) {
    return this.requests
      .createQueryBuilder('request')
      .leftJoin(
        'request.payout',
        'payout',
        'payout.providerUserId = :providerUserId',
        { providerUserId },
      )
      .leftJoin('payout.batch', 'batch')
      .where('request.providerUserId = :providerUserId', { providerUserId });
  }
}
