import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BASE_FEE, StrKey } from '@stellar/stellar-sdk';
import { randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, type QueryRunner } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import { paymentAuthFromRequest } from '@/api/gateway/gateway-request.state';
import {
  RequestSnapshotSource,
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import { StellarAccountService } from '@/api/stellar/stellar-account.service';
import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import { StellarService } from '@/infra/stellar/stellar.service';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import type {
  BuiltPayout,
  PayoutObservation,
  PayoutOperation,
  ScanCoverage,
  TransferProof,
} from '@/infra/stellar/usdc-ledger.types';
import { decimalToAtomic } from '@/utils/stellar-amount';
import type { PayoutConfig } from './config/payout.config';
import {
  PayoutBatchStatus as BatchStatus,
  PayoutBatchEntity,
  PayoutTrigger,
  ReconciliationStatus,
} from './entities/payout-batch.entity';
import { PayoutEntity, PayoutStatus } from './entities/payout.entity';
import {
  ReconciliationService,
  TREASURY_ADVISORY_LOCK,
} from './reconciliation.service';

const ACTIVE = [BatchStatus.PENDING, BatchStatus.SUBMITTED];
const PAGE_SIZE = 100;
type Group = {
  providerUserId: Uuid;
  wallet: string;
  amount: string;
  requests: ServiceRequestEntity[];
};
type Bundle = {
  batch: PayoutBatchEntity;
  payouts: PayoutEntity[];
  requests: ServiceRequestEntity[];
};
type Outcome = 'confirmed' | 'failed' | 'pending';
export type PayoutSummary = {
  status: 'disabled' | 'busy' | 'complete' | 'skipped' | 'pending' | 'error';
  prepared: number;
  resumed: number;
  confirmed: number;
  failed: number;
  submissionAttempts: number;
  eligibleAmount: string;
  pendingAmount: string;
  paidAmount: string;
  skipped: Record<string, { requests: number; amount: string }>;
  reasons: string[];
  batches: { id: string; txHash?: string; outcome: Outcome }[];
};

@Injectable()
export class PayoutService {
  private readonly payout: PayoutConfig;
  private readonly treasury: string | undefined;

  constructor(
    private readonly dataSource: DataSource,
    private readonly reconciliation: ReconciliationService,
    private readonly ledger: UsdcLedgerService,
    private readonly stellar: StellarService,
    private readonly accounts: StellarAccountService,
    config: ConfigService<AllConfigType>,
  ) {
    this.payout = config.getOrThrow('payout', { infer: true });
    this.treasury = config.get('x402.gatewayTreasuryAddress', {
      infer: true,
    });
  }

  async run(trigger = PayoutTrigger.MANUAL): Promise<PayoutSummary> {
    const summary: PayoutSummary = {
      status: 'complete',
      prepared: 0,
      resumed: 0,
      confirmed: 0,
      failed: 0,
      submissionAttempts: 0,
      eligibleAmount: '0',
      pendingAmount: '0',
      paidAmount: '0',
      skipped: {},
      reasons: [],
      batches: [],
    };
    if (!this.payout.enabled) return { ...summary, status: 'disabled' };
    if (
      ![
        PayoutTrigger.MANUAL,
        PayoutTrigger.SCHEDULE,
        PayoutTrigger.THRESHOLD,
      ].includes(trigger)
    )
      return { ...summary, status: 'error', reasons: ['invalid_trigger'] };
    let runner: QueryRunner | undefined;
    let locked = false;
    try {
      await this.ledger.assertPayoutReady();
      // Never call reconciliation while holding the same lock on another connection.
      await this.reconciliation.run();
      runner = this.dataSource.createQueryRunner();
      await runner.connect();
      const lock = await runner.query(
        'SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked',
        [TREASURY_ADVISORY_LOCK],
      );
      if (lock[0]?.locked !== true) {
        summary.status = 'busy';
        return summary;
      }
      locked = true;
      const active = await runner.manager
        .getRepository(PayoutBatchEntity)
        .createQueryBuilder('batch')
        .addSelect('batch.envelopeXdr')
        .where('batch.status IN (:...active)', { active: ACTIVE })
        .orderBy('batch.createdAt', 'ASC')
        .take(2)
        .getMany();
      if (active.length > 1)
        throw new PayoutStop('multiple_unresolved_batches');
      if (active.length) {
        summary.resumed++;
        const outcome = await this.resume(runner, active[0], summary);
        if (outcome !== 'confirmed') return summary;
      }
      const groups = await this.groups(runner, summary);
      summary.eligibleAmount = groups
        .reduce((total, group) => total + BigInt(group.amount), 0n)
        .toString();
      if (
        trigger === PayoutTrigger.THRESHOLD &&
        BigInt(summary.eligibleAmount) < BigInt(this.payout.thresholdAmount)
      ) {
        summary.status = 'skipped';
        summary.reasons.push('below_threshold');
        return summary;
      }
      const ready: Group[] = [];
      for (const group of groups) {
        if (BigInt(group.amount) < BigInt(this.payout.minAmount)) {
          skip(summary, 'below_minimum', group.requests, group.amount);
          continue;
        }
        try {
          if (
            !(await this.accounts.getAccountStatus(group.wallet)).canReceiveUsdc
          ) {
            skip(
              summary,
              'destination_cannot_receive_usdc',
              group.requests,
              group.amount,
            );
            continue;
          }
        } catch {
          skip(
            summary,
            'destination_status_unavailable',
            group.requests,
            group.amount,
          );
          continue;
        }
        ready.push(group);
      }
      const chunkSize = Math.min(100, this.payout.maxOpsPerTx);
      if (!Number.isSafeInteger(chunkSize) || chunkSize < 1)
        throw new PayoutStop('invalid_operation_limit');
      for (let index = 0; index < ready.length; index += chunkSize) {
        const chunk = ready.slice(index, index + chunkSize);
        const total = chunk.reduce(
          (amount, group) => amount + BigInt(group.amount),
          0n,
        );
        const balance = await this.ledger.getTreasuryBalance();
        if (!positiveInteger(balance.ledger))
          throw new PayoutStop('treasury_balance_unavailable');
        if (atomic(balance.amount) === null || BigInt(balance.amount) < total) {
          summary.status = 'skipped';
          summary.reasons.push('insufficient_treasury_usdc');
          return summary;
        }
        // This preflight is conservative (account helper ignores sponsorships).
        // Ledger rejection can still occur; send ERROR never releases reservations.
        const treasuryStatus = await this.accounts.getAccountStatus(
          this.treasury,
        );
        if (
          !treasuryStatus.xlm ||
          BigInt(decimalToAtomic(treasuryStatus.xlm.balance)) -
            BigInt(decimalToAtomic(treasuryStatus.xlm.minimumBalance)) <
            BigInt(BASE_FEE) * BigInt(chunk.length)
        ) {
          summary.status = 'skipped';
          summary.reasons.push('insufficient_xlm_for_fees');
          return summary;
        }
        const id = randomUUID() as Uuid;
        const operations = chunk.map((group) => ({
          destination: group.wallet,
          amount: group.amount,
        }));
        const built = await this.ledger.buildPayout(operations, id);
        if (
          built.opCount !== chunk.length ||
          built.totalAmount !== total.toString() ||
          !positiveInteger(built.startLedger) ||
          !this.ledger.matchesPreparedPayout(
            built.envelopeXdr,
            built.txHash,
            built.maxTime,
            operations,
          )
        )
          throw new PayoutStop('invalid_prepared_envelope');
        const batch = await this.prepare(runner, id, trigger, chunk, built);
        summary.prepared++;
        if ((await this.resume(runner, batch, summary)) !== 'confirmed')
          return summary;
      }
      if (!ready.length && !summary.confirmed) summary.status = 'skipped';
      return summary;
    } catch (error) {
      summary.status = 'error';
      summary.reasons.push(
        error instanceof PayoutStop ? error.message : 'payout_operation_failed',
      );
      return summary;
    } finally {
      if (runner) {
        try {
          if (locked)
            await runner.query(
              'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
              [TREASURY_ADVISORY_LOCK],
            );
        } catch {
          summary.status = 'error';
          summary.reasons.push('lock_cleanup_failed');
        } finally {
          try {
            await runner.release();
          } catch {
            summary.status = 'error';
            summary.reasons.push('connection_cleanup_failed');
          }
        }
      }
    }
  }

  private async groups(
    runner: QueryRunner,
    summary: PayoutSummary,
  ): Promise<Group[]> {
    const groups = new Map<string, Group>();
    const repository = runner.manager.getRepository(ServiceRequestEntity);
    let afterId: string | undefined;
    for (;;) {
      const query = repository
        .createQueryBuilder('request')
        .addSelect(['request.signedAuthDigest', 'request.reconciliationProof'])
        .where(
          'request.status = :status AND request.reconciliationStatus = :matched AND request.payoutId IS NULL',
          {
            status: ServiceRequestStatus.SETTLED,
            matched: ReconciliationStatus.MATCHED,
          },
        )
        .orderBy('request.id', 'ASC')
        .take(PAGE_SIZE);
      if (afterId) query.andWhere('request.id > :afterId', { afterId });
      const rows = await query.getMany();
      for (const row of rows) {
        const amount = atomic(row.providerAmount);
        if (!this.validReceipt(row)) {
          skip(
            summary,
            'invalid_receipt_or_snapshot',
            [row],
            (amount ?? 0n).toString(),
          );
          continue;
        }
        if (row.payoutWallet === this.treasury) {
          skip(summary, 'treasury_destination', [row], row.providerAmount);
          continue;
        }
        const key = JSON.stringify([row.providerUserId, row.payoutWallet]);
        const group = groups.get(key) ?? {
          providerUserId: row.providerUserId!,
          wallet: row.payoutWallet!,
          amount: '0',
          requests: [],
        };
        group.requests.push(row);
        group.amount = (BigInt(group.amount) + amount!).toString();
        groups.set(key, group);
      }
      if (rows.length < PAGE_SIZE) break;
      afterId = rows[rows.length - 1].id;
    }
    const valid: Group[] = [];
    for (const group of groups.values()) {
      if (atomic(group.amount) === null)
        skip(
          summary,
          'amount_exceeds_ledger_limit',
          group.requests,
          group.amount,
        );
      else valid.push(group);
    }
    return valid;
  }

  private validReceipt(row: ServiceRequestEntity): boolean {
    const provider = atomic(row.providerAmount),
      fee = atomic(row.feeAmount),
      total = atomic(row.totalAmount);
    if (
      row.status !== ServiceRequestStatus.SETTLED ||
      provider === null ||
      fee === null ||
      total === null ||
      total <= 0n ||
      provider + fee !== total ||
      !row.providerUserId ||
      !StrKey.isValidEd25519PublicKey(row.payoutWallet ?? '') ||
      ![
        RequestSnapshotSource.CAPTURED,
        RequestSnapshotSource.LEGACY_INFERRED,
      ].includes(row.snapshotSource)
    )
      return false;
    const auth = paymentAuthFromRequest(row, this.stellar.usdcContractId);
    const proof = row.reconciliationProof as TransferProof;
    return (
      !!auth &&
      proof?.txHash === row.txHash &&
      this.ledger.matchesStoredTransferProof(proof, auth)
    );
  }

  private async prepare(
    runner: QueryRunner,
    id: Uuid,
    trigger: PayoutTrigger,
    groups: Group[],
    built: BuiltPayout,
  ): Promise<PayoutBatchEntity> {
    return transaction(runner, 'preparation_persistence_unknown', async () => {
      const requests = runner.manager.getRepository(ServiceRequestEntity);
      const planned = groups.flatMap((group) => group.requests);
      const locked = await requests
        .createQueryBuilder('request')
        .addSelect(['request.signedAuthDigest', 'request.reconciliationProof'])
        .where('request.id IN (:...ids)', { ids: planned.map((row) => row.id) })
        .setLock('pessimistic_write')
        .getMany();
      if (
        locked.length !== planned.length ||
        locked.some((row) => {
          const prior = planned.find((item) => item.id === row.id);
          return (
            !prior ||
            row.payoutId != null ||
            row.reconciliationStatus !== ReconciliationStatus.MATCHED ||
            !this.validReceipt(row) ||
            row.providerUserId !== prior.providerUserId ||
            row.payoutWallet !== prior.payoutWallet ||
            row.providerAmount !== prior.providerAmount ||
            row.txHash !== prior.txHash
          );
        })
      )
        throw new PayoutStop('reservation_conflict');
      const batches = runner.manager.getRepository(PayoutBatchEntity);
      const batch = await batches.save(
        batches.create({
          id,
          ...built,
          status: BatchStatus.PENDING,
          trigger,
          network: 'stellar:testnet',
          createdBy: SYSTEM_USER_ID,
          updatedBy: SYSTEM_USER_ID,
        }),
      );
      const payouts = runner.manager.getRepository(PayoutEntity);
      for (const group of groups) {
        const payout = await payouts.save(
          payouts.create({
            batchId: id,
            providerUserId: group.providerUserId,
            payoutWallet: group.wallet,
            amount: group.amount,
            requestCount: group.requests.length,
            status: PayoutStatus.PENDING,
            createdBy: SYSTEM_USER_ID,
            updatedBy: SYSTEM_USER_ID,
          }),
        );
        const result = await requests.update(
          {
            id: In(group.requests.map((row) => row.id)),
            status: ServiceRequestStatus.SETTLED,
            reconciliationStatus: ReconciliationStatus.MATCHED,
            payoutId: IsNull(),
          },
          { payoutId: payout.id, updatedBy: SYSTEM_USER_ID },
        );
        if (result.affected !== group.requests.length)
          throw new PayoutStop('reservation_conflict');
      }
      return batch;
    });
  }

  private async loadBundle(
    runner: QueryRunner,
    batch: PayoutBatchEntity,
    lock = false,
  ): Promise<Bundle> {
    const payoutQuery = runner.manager
      .getRepository(PayoutEntity)
      .createQueryBuilder('payout')
      .where('payout.batchId = :batchId', { batchId: batch.id });
    if (lock) payoutQuery.setLock('pessimistic_write');
    const payouts = await payoutQuery.getMany();
    const requestQuery = runner.manager
      .getRepository(ServiceRequestEntity)
      .createQueryBuilder('request')
      .addSelect(['request.signedAuthDigest', 'request.reconciliationProof'])
      .where('request.payoutId IN (:...ids)', {
        ids: payouts.map((payout) => payout.id),
      });
    if (lock) requestQuery.setLock('pessimistic_write');
    return {
      batch,
      payouts,
      requests: payouts.length ? await requestQuery.getMany() : [],
    };
  }

  private validBundle({ batch, payouts, requests }: Bundle): boolean {
    if (
      batch.network !== 'stellar:testnet' ||
      !positiveInteger(batch.startLedger) ||
      !ACTIVE.includes(batch.status) ||
      !payouts.length ||
      payouts.length > 100 ||
      payouts.length !== batch.opCount ||
      atomic(batch.totalAmount) === null ||
      payouts.some(
        (payout) =>
          payout.status !== PayoutStatus.PENDING ||
          atomic(payout.amount) === null ||
          BigInt(payout.amount) <= 0n ||
          payout.payoutWallet === this.treasury,
      ) ||
      payouts
        .reduce((sum, payout) => sum + BigInt(payout.amount), 0n)
        .toString() !== batch.totalAmount
    )
      return false;
    for (const payout of payouts) {
      const rows = requests.filter((row) => row.payoutId === payout.id);
      if (
        rows.length !== payout.requestCount ||
        !rows.length ||
        rows.some(
          (row) =>
            !this.validReceipt(row) ||
            row.providerUserId !== payout.providerUserId ||
            row.payoutWallet !== payout.payoutWallet,
        ) ||
        rows
          .reduce((sum, row) => sum + BigInt(row.providerAmount), 0n)
          .toString() !== payout.amount
      )
        return false;
    }
    return this.ledger.matchesPreparedPayout(
      batch.envelopeXdr!,
      batch.txHash!,
      batch.maxTime!,
      operations(payouts),
    );
  }

  private async resume(
    runner: QueryRunner,
    batch: PayoutBatchEntity,
    summary: PayoutSummary,
  ): Promise<Outcome> {
    summary.pendingAmount = batch.totalAmount;
    const bundle = await this.loadBundle(runner, batch);
    if (!this.validBundle(bundle)) {
      summary.status = 'pending';
      summary.reasons.push('prepared_batch_mismatch');
      this.record(summary, batch, 'pending');
      return 'pending';
    }
    const observed = await this.observe(batch);
    const finished = await this.finishObservation(
      runner,
      bundle,
      observed,
      summary,
    );
    if (finished) return finished;
    // Only a fresh, retained NOT_FOUND while the signed time bound is still live
    // permits a same-envelope retry. An unavailable/stale observation stays pending.
    if (
      observed.outcome !== 'unknown' ||
      observed.coverage.reason !== 'timebound_still_live'
    ) {
      summary.status = 'pending';
      summary.reasons.push('payout_observation_unknown');
      this.record(summary, batch, 'pending');
      return 'pending';
    }
    const latest = await this.ledger.getLatestLedger();
    if (
      !positiveInteger(latest.sequence) ||
      !/^[1-9]\d*$/.test(String(latest.closeTime)) ||
      BigInt(latest.closeTime) > BigInt(batch.maxTime!)
    ) {
      summary.status = 'pending';
      summary.reasons.push('awaiting_conclusive_expiry');
      this.record(summary, batch, 'pending');
      return 'pending';
    }
    if (batch.status === BatchStatus.PENDING) {
      const changed = await runner.manager
        .getRepository(PayoutBatchEntity)
        .update(
          { id: batch.id, status: BatchStatus.PENDING },
          {
            status: BatchStatus.SUBMITTED,
            submittedAt: new Date(),
            updatedBy: SYSTEM_USER_ID,
          },
        );
      if (changed.affected !== 1)
        throw new PayoutStop('submission_state_conflict');
      batch.status = BatchStatus.SUBMITTED;
    }
    summary.submissionAttempts++;
    try {
      const response = await this.ledger.sendPayout(
        batch.envelopeXdr!,
        batch.txHash!,
      );
      if (response.status === 'ERROR') {
        const code = response.errorResult?.result.type;
        summary.reasons.push(
          code === 'txInsufficientBalance' || code === 'txInsufficientFee'
            ? 'submission_insufficient_xlm'
            : 'submission_rejected_unknown',
        );
      } else if (
        response.status !== 'PENDING' &&
        response.status !== 'DUPLICATE'
      )
        summary.reasons.push('submission_retry_later');
    } catch {
      summary.reasons.push('submission_outcome_unknown');
    }
    const outcome = await this.finishObservation(
      runner,
      bundle,
      await this.observe(batch),
      summary,
    );
    if (outcome) return outcome;
    summary.status = 'pending';
    this.record(summary, batch, 'pending');
    return 'pending';
  }

  private async observe(batch: PayoutBatchEntity): Promise<PayoutObservation> {
    try {
      return await this.ledger.observePayout(
        batch.txHash!,
        batch.startLedger!,
        batch.maxTime!,
      );
    } catch {
      return {
        outcome: 'unknown',
        coverage: {
          startLedger: batch.startLedger!,
          targetLedger: batch.startLedger!,
          scannedThroughLedger: 0,
          pages: 0,
          complete: false,
          reason: 'rpc_unavailable',
        },
      };
    }
  }

  private async finishObservation(
    runner: QueryRunner,
    bundle: Bundle,
    observed: PayoutObservation,
    summary: PayoutSummary,
  ): Promise<'confirmed' | 'failed' | null> {
    const { batch, payouts } = bundle;
    let reason: string;
    let proof: Record<string, unknown>;
    let confirmed = false;
    if (observed.outcome === 'confirmed' || observed.outcome === 'failed') {
      confirmed = observed.outcome === 'confirmed';
      const matches = confirmed
        ? this.ledger.matchesStoredPayoutProof(
            observed.proof,
            batch.txHash!,
            operations(payouts),
          )
        : this.ledger.matchesStoredPayoutFailureProof(
            observed.proof,
            batch.txHash!,
            operations(payouts),
          );
      if (
        !matches ||
        observed.proof.ledger < batch.startLedger! ||
        !this.ledger.matchesPreparedPayout(
          observed.proof.envelopeXdr,
          batch.txHash!,
          batch.maxTime!,
          operations(payouts),
        )
      ) {
        summary.reasons.push('payout_proof_mismatch');
        return null;
      }
      reason = confirmed ? '' : 'onchain_transaction_failed';
      proof = observed.proof;
    } else if (
      observed.outcome === 'absent' &&
      validAbsence(observed.coverage, batch)
    ) {
      const latest = await this.ledger.getLatestLedger();
      if (
        !positiveInteger(latest.sequence) ||
        latest.sequence < observed.coverage.latestLedger! ||
        !/^[1-9]\d*$/.test(String(latest.closeTime)) ||
        BigInt(latest.closeTime) <= BigInt(batch.maxTime!) ||
        BigInt(latest.closeTime) <
          BigInt(observed.coverage.latestLedgerCloseTime!)
      )
        return null;
      reason = 'payout_absent_after_signed_expiry';
      proof = {
        version: 1,
        kind: 'payout_absence',
        txHash: batch.txHash,
        startLedger: batch.startLedger,
        maxTime: batch.maxTime,
        coverage: observed.coverage,
        observedAt: new Date().toISOString(),
      };
    } else return null;
    await transaction(runner, 'payout_finalization_unknown', async () => {
      const fresh = await this.loadBundle(runner, batch, true);
      if (!this.validBundle(fresh)) throw new PayoutStop('assignment_changed');
      const changed = await runner.manager
        .getRepository(PayoutBatchEntity)
        .update({ id: batch.id, status: In(ACTIVE) }, {
          status: confirmed ? BatchStatus.CONFIRMED : BatchStatus.FAILED,
          ...(confirmed ? { confirmedAt: new Date() } : {}),
          reconciliationStatus: confirmed
            ? ReconciliationStatus.MATCHED
            : observed.outcome === 'absent'
              ? ReconciliationStatus.NOT_FOUND
              : ReconciliationStatus.MISMATCH,
          reconciliationProof: proof,
          reconciledAt: new Date(),
          failureReason: reason || null,
          updatedBy: SYSTEM_USER_ID,
        } as QueryDeepPartialEntity<PayoutBatchEntity>);
      if (changed.affected !== 1) throw new PayoutStop('batch_state_conflict');
      const updated = await runner.manager.getRepository(PayoutEntity).update(
        {
          id: In(fresh.payouts.map((payout) => payout.id)),
          batchId: batch.id,
          status: PayoutStatus.PENDING,
        },
        {
          status: confirmed ? PayoutStatus.CONFIRMED : PayoutStatus.FAILED,
          updatedBy: SYSTEM_USER_ID,
        },
      );
      if (updated.affected !== fresh.payouts.length)
        throw new PayoutStop('payout_state_conflict');
      if (!confirmed) {
        const released = await runner.manager
          .getRepository(ServiceRequestEntity)
          .update(
            {
              id: In(fresh.requests.map((row) => row.id)),
              payoutId: In(fresh.payouts.map((payout) => payout.id)),
            },
            { payoutId: null, updatedBy: SYSTEM_USER_ID },
          );
        if (released.affected !== fresh.requests.length)
          throw new PayoutStop('release_conflict');
      }
    });
    const outcome = confirmed ? 'confirmed' : 'failed';
    summary[outcome]++;
    summary.pendingAmount = '0';
    if (confirmed)
      summary.paidAmount = (
        BigInt(summary.paidAmount) + BigInt(batch.totalAmount)
      ).toString();
    else summary.reasons.push(reason!);
    this.record(summary, batch, outcome);
    return outcome;
  }

  private record(
    summary: PayoutSummary,
    batch: PayoutBatchEntity,
    outcome: Outcome,
  ): void {
    summary.batches.push({
      id: batch.id,
      ...(typeof batch.txHash === 'string' &&
      /^[a-f0-9]{64}$/.test(batch.txHash)
        ? { txHash: batch.txHash }
        : {}),
      outcome,
    });
  }
}

class PayoutStop extends Error {}
async function transaction<T>(
  runner: QueryRunner,
  reason: string,
  task: () => Promise<T>,
): Promise<T> {
  try {
    await runner.startTransaction();
    const result = await task();
    await runner.commitTransaction();
    return result;
  } catch {
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    } catch {
      /* Never leak SQL/evidence. */
    }
    throw new PayoutStop(reason);
  }
}
function operations(payouts: PayoutEntity[]): PayoutOperation[] {
  return payouts.map((payout) => ({
    destination: payout.payoutWallet,
    amount: payout.amount,
  }));
}
function atomic(value: unknown): bigint | null {
  return typeof value === 'string' &&
    /^(0|[1-9]\d*)$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
    ? BigInt(value)
    : null;
}
function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function validAbsence(
  coverage: ScanCoverage,
  batch: PayoutBatchEntity,
): boolean {
  return (
    coverage.complete === true &&
    coverage.startLedger === batch.startLedger &&
    positiveInteger(coverage.oldestLedger) &&
    coverage.oldestLedger <= batch.startLedger! &&
    positiveInteger(coverage.latestLedger) &&
    coverage.latestLedger >= batch.startLedger! &&
    coverage.targetLedger === coverage.latestLedger &&
    coverage.scannedThroughLedger === coverage.latestLedger &&
    /^[1-9]\d*$/.test(coverage.latestLedgerCloseTime ?? '') &&
    BigInt(coverage.latestLedgerCloseTime!) > BigInt(batch.maxTime!)
  );
}
function skip(
  summary: PayoutSummary,
  reason: string,
  rows: ServiceRequestEntity[],
  amount: string,
): void {
  const previous = summary.skipped[reason] ?? { requests: 0, amount: '0' };
  summary.skipped[reason] = {
    requests: previous.requests + rows.length,
    amount: (BigInt(previous.amount) + BigInt(amount)).toString(),
  };
}
