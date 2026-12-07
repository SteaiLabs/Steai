import { Injectable } from '@nestjs/common';
import { StrKey, rpc } from '@stellar/stellar-sdk';
import { DataSource, type Repository } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import {
  hasCompleteAbsenceProof,
  paymentAuthFromRequest,
} from '@/api/gateway/gateway-request.state';
import {
  RequestSnapshotSource,
  ServiceRequestStatus as RequestStatus,
  ServiceRequestEntity,
} from '@/api/provider/entities/service-request.entity';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import {
  decodeEnvelope,
  extractTransferAuth,
} from '@/infra/stellar/payment-auth';
import { StellarService } from '@/infra/stellar/stellar.service';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import type {
  TransactionProof,
  TransferProof,
} from '@/infra/stellar/usdc-ledger.types';
import {
  PayoutBatchEntity,
  PayoutBatchStatus,
  ReconciliationStatus as Status,
} from './entities/payout-batch.entity';
import { PayoutEntity, PayoutStatus } from './entities/payout.entity';
import { ReconciliationRunEntity } from './entities/reconciliation-run.entity';
import type {
  ReconciliationIssue,
  ReconciliationReport,
} from './reconciliation-report';

/** Step 7 MUST hold this same session lock for reservation, submission and finalization.
 * Acquire before starting a DB snapshot so a waiter cannot observe pre-payout state.
 */
export const TREASURY_ADVISORY_LOCK = 'steai:treasury:stellar:testnet';
const PAGE_SIZE = 100;

type Check = {
  status: Status;
  reason?: string;
  proof?: TransferProof | TransactionProof;
  backfill?: Partial<ServiceRequestEntity>;
};

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: UsdcLedgerService,
    private readonly stellar: StellarService,
  ) {}

  async run(): Promise<ReconciliationReport> {
    const runner = this.dataSource.createQueryRunner();
    let locked = false;
    try {
      await runner.connect();
      await runner.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
        TREASURY_ADVISORY_LOCK,
      ]);
      locked = true;
      await runner.startTransaction('REPEATABLE READ');
      const requests = runner.manager.getRepository(ServiceRequestEntity);
      const batches = runner.manager.getRepository(PayoutBatchEntity);
      const runs = runner.manager.getRepository(ReconciliationRunEntity);
      const snapshotAt = new Date().toISOString();
      const rows = await readPages(requests, [
        'row.signedAuthDigest',
        'row.reconciliationProof',
      ]);
      const batchRows = await readPages(batches, [
        'row.envelopeXdr',
        'row.reconciliationProof',
      ]);
      const payouts = await readPages(
        runner.manager.getRepository(PayoutEntity),
      );
      const issues: ReconciliationIssue[] = [];
      const duplicates = duplicateTransactions(rows);
      const identities = new Map(
        rows
          .filter((row) => row.paymentHash)
          .map((row) => [row.paymentHash!, row.id]),
      );
      let backfilled = 0;
      for (const row of rows.filter(
        (item) => item.status === RequestStatus.SETTLED,
      )) {
        const check = duplicates.has(row.id)
          ? {
              status: Status.MISMATCH,
              reason: 'duplicate_settlement_transaction',
            }
          : await this.checkRequest(row);
        if (check.backfill?.paymentHash) {
          const owner = identities.get(check.backfill.paymentHash);
          if (owner && owner !== row.id) {
            check.status = Status.MISMATCH;
            check.reason = 'duplicate_payment_identity';
            delete check.backfill;
            delete check.proof;
          } else identities.set(check.backfill.paymentHash, row.id);
        }
        if (check.reason)
          issues.push({
            kind: 'request',
            id: row.requestId,
            reason: check.reason,
          });
        if (check.backfill) backfilled++;
        await this.annotateRequest(requests, row, check);
      }
      for (const batch of batchRows.filter(
        (item) => item.status === PayoutBatchStatus.CONFIRMED,
      )) {
        const check = await this.checkBatch(
          batch,
          payouts.filter((item) => item.batchId === batch.id),
          rows,
        );
        if (check.reason)
          issues.push({ kind: 'batch', id: batch.id, reason: check.reason });
        if (
          batch.reconciliationStatus !== check.status ||
          (check.proof && batch.reconciliationProof !== check.proof)
        ) {
          const patch = {
            reconciliationStatus: check.status,
            reconciledAt: new Date(),
            ...(check.proof ? { reconciliationProof: check.proof } : {}),
            updatedBy: SYSTEM_USER_ID,
          };
          const result = await batches.update(
            { id: batch.id, status: PayoutBatchStatus.CONFIRMED },
            patch as QueryDeepPartialEntity<PayoutBatchEntity>,
          );
          if (result.affected !== 1)
            throw new Error('Concurrent payout reconciliation');
          Object.assign(batch, patch);
        }
      }
      let balance: { amount: string; ledger: number } | undefined;
      try {
        balance = await this.ledger.getTreasuryBalance();
        if (
          atomic(balance.amount) === null ||
          !Number.isSafeInteger(balance.ledger) ||
          balance.ledger <= 0
        )
          throw new Error('Invalid balance observation');
      } catch {
        balance = undefined;
        issues.push({ kind: 'treasury', reason: 'balance_unavailable' });
      }
      const report = this.report(
        rows,
        batchRows,
        payouts,
        issues,
        balance,
        snapshotAt,
        backfilled,
      );
      const saved = await runs.save(
        runs.create({
          network: 'stellar:testnet',
          completedAt: new Date(report.completedAt),
          counts: report.counts,
          totals: report.totals,
          mismatches: issues,
          coverage: report.coverage,
          createdBy: SYSTEM_USER_ID,
          updatedBy: SYSTEM_USER_ID,
        }),
      );
      report.runId = saved.id;
      await runner.commitTransaction();
      return report;
    } catch {
      try {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
      } catch {
        /* Cleanup failure is sanitized as well. A lost commit ack is ambiguous. */
      }
      // Driver errors may contain hidden SQL parameters/evidence. Never propagate them.
      throw new Error('Reconciliation failed; completion not confirmed');
    } finally {
      try {
        if (locked)
          await runner
            .query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [
              TREASURY_ADVISORY_LOCK,
            ])
            .catch(() => {
              throw new Error('Reconciliation lock cleanup failed');
            });
      } finally {
        await runner.release().catch(() => {
          throw new Error('Reconciliation connection cleanup failed');
        });
      }
    }
  }

  private async checkRequest(row: ServiceRequestEntity): Promise<Check> {
    if (!validSplit(row))
      return { status: Status.MISMATCH, reason: 'invalid_fee_split' };
    if (
      !row.providerUserId ||
      !StrKey.isValidEd25519PublicKey(row.payoutWallet ?? '') ||
      ![
        RequestSnapshotSource.CAPTURED,
        RequestSnapshotSource.LEGACY_INFERRED,
      ].includes(row.snapshotSource)
    )
      return { status: Status.MISMATCH, reason: 'missing_provider_snapshot' };
    if (!validHash(row.txHash))
      return { status: Status.MISMATCH, reason: 'invalid_transaction_hash' };
    const auth = paymentAuthFromRequest(row, this.stellar.usdcContractId);
    const stored = row.reconciliationProof as TransferProof;
    if (
      auth &&
      stored?.txHash === row.txHash &&
      this.ledger.matchesStoredTransferProof(stored, auth)
    )
      return { status: Status.MATCHED, proof: stored };
    const transaction = await this.lookup(row.txHash);
    if (!transaction)
      return { status: Status.PENDING, reason: 'rpc_unavailable' };
    if (transaction.status === rpc.Api.GetTransactionStatus.NOT_FOUND)
      return { status: Status.NOT_FOUND, reason: 'transaction_not_found' };
    if (transaction.status !== rpc.Api.GetTransactionStatus.SUCCESS)
      return { status: Status.MISMATCH, reason: 'transaction_failed' };
    let expected = auth;
    let backfill: Partial<ServiceRequestEntity> | undefined;
    if (!expected) {
      // Only explicitly identified legacy rows may infer identity from their
      // recorded transaction. Never rewrite provider ownership/wallet snapshots.
      if (row.snapshotSource !== RequestSnapshotSource.LEGACY_INFERRED)
        return {
          status: Status.MISMATCH,
          reason: 'incomplete_payment_identity',
        };
      try {
        const tx = decodeEnvelope(
          transaction.envelopeXdr,
          this.stellar.networkPassphrase,
        );
        if (tx.operations.length !== 1)
          throw new Error('Ambiguous legacy transaction');
        expected = extractTransferAuth(
          tx,
          this.stellar.usdcContractId,
          this.stellar.networkPassphrase,
        );
        backfill = {
          network: expected.network,
          authNonce: expected.nonce,
          authExpirationLedger: String(expected.expirationLedger),
          payTo: expected.payTo,
          paymentHash: expected.paymentHash,
          signedAuthDigest: expected.signedAuthDigest,
        };
        if (
          row.payer !== expected.payer ||
          row.totalAmount !== expected.amount ||
          Object.entries(backfill).some(
            ([key, value]) => row[key] != null && row[key] !== value,
          )
        )
          return {
            status: Status.MISMATCH,
            reason: 'legacy_identity_conflict',
          };
      } catch {
        return {
          status: Status.MISMATCH,
          reason: 'unsupported_legacy_authorization',
        };
      }
    }
    const proof = this.ledger.proveTransfer(transaction, expected);
    if (!proof)
      return { status: Status.MISMATCH, reason: 'transfer_does_not_match' };
    return {
      status: Status.MATCHED,
      proof: backfill
        ? ({
            ...proof,
            provenance: {
              authSource: 'recorded_transaction',
              snapshotSource: 'legacy_inferred',
            },
          } as TransferProof)
        : proof,
      backfill,
    };
  }

  private async lookup(
    hash: string,
  ): Promise<rpc.Api.GetTransactionResponse | null> {
    try {
      // The helper enforces configured network and freshness; NOT_FOUND is an
      // availability classification, never proof that a payment did not happen.
      await this.ledger.getLatestLedger();
      const tx = await this.stellar.rpc.getTransaction(hash);
      return tx.txHash === hash ? tx : null;
    } catch {
      return null;
    }
  }

  private async annotateRequest(
    repository: Repository<ServiceRequestEntity>,
    row: ServiceRequestEntity,
    check: Check,
  ): Promise<void> {
    if (
      row.reconciliationStatus === check.status &&
      !check.backfill &&
      (!check.proof || row.reconciliationProof === check.proof)
    )
      return;
    const patch: Partial<ServiceRequestEntity> = {
      ...check.backfill,
      reconciliationStatus: check.status,
      reconciledAt: new Date(),
      ...(check.proof ? { reconciliationProof: check.proof } : {}),
      updatedBy: SYSTEM_USER_ID,
    };
    const result = await repository.update(
      { id: row.id, status: RequestStatus.SETTLED },
      patch as QueryDeepPartialEntity<ServiceRequestEntity>,
    );
    if (result.affected !== 1)
      throw new Error('Concurrent request reconciliation');
    Object.assign(row, patch);
  }

  private async checkBatch(
    batch: PayoutBatchEntity,
    payouts: PayoutEntity[],
    requests: ServiceRequestEntity[],
  ): Promise<Check> {
    const total = atomic(batch.totalAmount);
    if (
      batch.network !== 'stellar:testnet' ||
      !validHash(batch.txHash) ||
      !batch.envelopeXdr ||
      !payouts.length ||
      payouts.length !== batch.opCount ||
      total === null ||
      total <= 0n ||
      payouts.some(
        (payout) =>
          atomic(payout.amount) === null ||
          BigInt(payout.amount) <= 0n ||
          payout.status !== PayoutStatus.CONFIRMED,
      ) ||
      payouts.reduce((sum, payout) => sum + BigInt(payout.amount), 0n) !== total
    )
      return { status: Status.MISMATCH, reason: 'invalid_payout_rows' };
    for (const payout of payouts) {
      const assigned = requests.filter((row) => row.payoutId === payout.id);
      if (
        assigned.length !== payout.requestCount ||
        !assigned.length ||
        assigned.some(
          (row) =>
            row.status !== RequestStatus.SETTLED ||
            row.providerUserId !== payout.providerUserId ||
            row.payoutWallet !== payout.payoutWallet ||
            !validSplit(row),
        ) ||
        assigned.reduce((sum, row) => sum + BigInt(row.providerAmount), 0n) !==
          BigInt(payout.amount)
      )
        return {
          status: Status.MISMATCH,
          reason: 'payout_assignment_mismatch',
        };
      if (assigned.some((row) => row.reconciliationStatus !== Status.MATCHED))
        return { status: Status.PENDING, reason: 'payout_receipts_unverified' };
    }
    const operations = payouts.map((payout) => ({
      destination: payout.payoutWallet,
      amount: payout.amount,
    }));
    const stored = batch.reconciliationProof as TransactionProof;
    const matches = (proof: TransactionProof) =>
      this.ledger.matchesStoredPayoutProof(proof, batch.txHash!, operations) &&
      this.ledger.matchesStoredPayoutProof(
        { ...proof, envelopeXdr: batch.envelopeXdr! },
        batch.txHash!,
        operations,
      );
    if (stored && matches(stored))
      return { status: Status.MATCHED, proof: stored };
    const tx = await this.lookup(batch.txHash!);
    if (!tx) return { status: Status.PENDING, reason: 'rpc_unavailable' };
    if (tx.status === rpc.Api.GetTransactionStatus.NOT_FOUND)
      return {
        status: Status.NOT_FOUND,
        reason: 'payout_transaction_not_found',
      };
    const proof = this.ledger.provePayout(tx, batch.txHash!, operations);
    return proof && matches(proof)
      ? { status: Status.MATCHED, proof }
      : { status: Status.MISMATCH, reason: 'payout_transaction_mismatch' };
  }

  private report(
    rows: ServiceRequestEntity[],
    batches: PayoutBatchEntity[],
    payouts: PayoutEntity[],
    issues: ReconciliationIssue[],
    balance: { amount: string; ledger: number } | undefined,
    snapshotAt: string,
    backfilled: number,
  ): ReconciliationReport {
    const batchMap = new Map(batches.map((batch) => [batch.id, batch]));
    const payoutMap = new Map(payouts.map((payout) => [payout.id, payout]));
    const invalidAmounts = rows.filter((row) =>
      [row.providerAmount, row.feeAmount, row.totalAmount].some(
        (value) => atomic(value) === null,
      ),
    );
    for (const row of invalidAmounts)
      issues.push({
        kind: 'request',
        id: row.requestId,
        reason: 'invalid_record_amount',
      });
    const matched = rows.filter(
      (row) =>
        row.status === RequestStatus.SETTLED &&
        row.reconciliationStatus === Status.MATCHED,
    );
    const uncertain = rows.filter(
      (row) =>
        [RequestStatus.SETTLING, RequestStatus.SETTLE_UNKNOWN].includes(
          row.status,
        ) ||
        (row.status === RequestStatus.SETTLE_FAILED &&
          !hasCompleteAbsenceProof(row)),
    );
    for (const row of uncertain)
      issues.push({
        kind: 'request',
        id: row.requestId,
        reason: 'settlement_unknown',
      });
    const confirmed = batches.filter(
      (batch) =>
        batch.status === PayoutBatchStatus.CONFIRMED &&
        batch.reconciliationStatus === Status.MATCHED,
    );
    const confirmedIds = new Set(confirmed.map((batch) => batch.id));
    const paid = (row: ServiceRequestEntity) => {
      const payout = payoutMap.get(row.payoutId!);
      return (
        !!payout &&
        payout.status === PayoutStatus.CONFIRMED &&
        confirmedIds.has(payout.batchId)
      );
    };
    const unpaid = matched.filter((row) => !paid(row));
    const reserved = unpaid.filter((row) => {
      const payout = payoutMap.get(row.payoutId!);
      const batch = payout && batchMap.get(payout.batchId);
      return (
        !!batch &&
        [PayoutBatchStatus.PENDING, PayoutBatchStatus.SUBMITTED].includes(
          batch.status,
        )
      );
    });
    const totals: Record<string, string> = {
      received: sum(matched.map((row) => row.totalAmount)),
      fees: sum(matched.map((row) => row.feeAmount)),
      paid: sum(confirmed.map((batch) => batch.totalAmount)),
      unpaidLiabilities: sum(unpaid.map((row) => row.providerAmount)),
      reservedLiabilities: sum(reserved.map((row) => row.providerAmount)),
      uncertainSettlementAmount: sum(uncertain.map((row) => row.totalAmount)),
      unverifiedSettledAmount: sum(
        rows
          .filter(
            (row) =>
              row.status === RequestStatus.SETTLED &&
              row.reconciliationStatus !== Status.MATCHED,
          )
          .map((row) => row.totalAmount),
      ),
      unverifiedPayoutAmount: sum(
        batches
          .filter(
            (batch) =>
              batch.status === PayoutBatchStatus.CONFIRMED &&
              batch.reconciliationStatus !== Status.MATCHED,
          )
          .map((batch) => batch.totalAmount),
      ),
    };
    if (balance) {
      totals.treasuryBalance = balance.amount;
      const difference =
        BigInt(balance.amount) - BigInt(totals.unpaidLiabilities);
      totals.surplus = (difference > 0n ? difference : 0n).toString();
      const apparentDeficit = difference < 0n ? -difference : 0n;
      // Inclusion may precede our confirmation write. Reserved/submitted or
      // unverified payouts can already have debited the observed treasury.
      const unconfirmedExposure =
        BigInt(totals.reservedLiabilities) +
        BigInt(totals.unverifiedPayoutAmount);
      const indeterminate =
        apparentDeficit < unconfirmedExposure
          ? apparentDeficit
          : unconfirmedExposure;
      totals.indeterminateShortfall = indeterminate.toString();
      totals.shortfall = (apparentDeficit - indeterminate).toString();
      if (indeterminate > 0n)
        issues.push({
          kind: 'treasury',
          reason: 'payout_balance_indeterminate',
        });
      if (apparentDeficit > indeterminate)
        issues.push({
          kind: 'treasury',
          reason: 'provider_liability_shortfall',
        });
    }
    const counts: Record<string, number> = {
      requests: rows.length,
      invalidAmounts: invalidAmounts.length,
      settled: rows.filter((row) => row.status === RequestStatus.SETTLED)
        .length,
      matched: matched.length,
      mismatch: rows.filter(
        (row) =>
          row.status === RequestStatus.SETTLED &&
          row.reconciliationStatus === Status.MISMATCH,
      ).length,
      notFound: rows.filter(
        (row) =>
          row.status === RequestStatus.SETTLED &&
          row.reconciliationStatus === Status.NOT_FOUND,
      ).length,
      pending: rows.filter(
        (row) =>
          row.status === RequestStatus.SETTLED &&
          row.reconciliationStatus === Status.PENDING,
      ).length,
      uncertainSettlements: uncertain.length,
      legacySnapshots: rows.filter(
        (row) => row.snapshotSource === RequestSnapshotSource.LEGACY_INFERRED,
      ).length,
      legacyAuthBackfilled: backfilled,
      confirmedBatches: batches.filter(
        (batch) => batch.status === PayoutBatchStatus.CONFIRMED,
      ).length,
      matchedBatches: confirmed.length,
      issues: issues.length,
    };
    return {
      runId: '',
      completedAt: new Date().toISOString(),
      counts,
      totals,
      issues,
      coverage: {
        databaseSnapshotAt: snapshotAt,
        balanceLedger: balance?.ledger,
        complete: issues.length === 0,
      },
      records: rows.map((row) => {
        const payout = payoutMap.get(row.payoutId!);
        const batch = payout && batchMap.get(payout.batchId);
        return {
          requestId: row.requestId,
          service: row.serviceId,
          payer: row.payer ?? '',
          providerAmount: row.providerAmount,
          feeAmount: row.feeAmount,
          totalAmount: row.totalAmount,
          status: RequestStatus[row.status] ?? 'UNKNOWN',
          transaction: validHash(row.txHash)
            ? this.stellar.explorerUrl.tx(row.txHash)
            : '',
          payoutTransaction: validHash(batch?.txHash)
            ? this.stellar.explorerUrl.tx(batch.txHash)
            : '',
          reconciliation: Status[row.reconciliationStatus] ?? 'UNKNOWN',
          snapshotSource:
            RequestSnapshotSource[row.snapshotSource] ?? 'UNKNOWN',
        };
      }),
    };
  }
}

async function readPages<T extends { id: string }>(
  repository: Repository<T>,
  hidden: string[] = [],
): Promise<T[]> {
  const all: T[] = [];
  let afterId: string | undefined;
  for (;;) {
    const query = repository
      .createQueryBuilder('row')
      .orderBy('row.id', 'ASC')
      .take(PAGE_SIZE);
    if (hidden.length) query.addSelect(hidden);
    if (afterId) query.where('row.id > :afterId', { afterId });
    const page = await query.getMany();
    all.push(...page);
    if (page.length < PAGE_SIZE) return all;
    afterId = page[page.length - 1].id;
  }
}

function atomic(value: unknown): bigint | null {
  return typeof value === 'string' &&
    /^(0|[1-9]\d*)$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
    ? BigInt(value)
    : null;
}
function validSplit(row: ServiceRequestEntity): boolean {
  const provider = atomic(row.providerAmount);
  const fee = atomic(row.feeAmount);
  const total = atomic(row.totalAmount);
  return (
    provider !== null &&
    fee !== null &&
    total !== null &&
    total > 0n &&
    provider + fee === total
  );
}
function validHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
function sum(values: string[]): string {
  return values
    .reduce((total, value) => total + (atomic(value) ?? 0n), 0n)
    .toString();
}
function duplicateTransactions(rows: ServiceRequestEntity[]): Set<string> {
  const owners = new Map<string, string[]>();
  for (const row of rows) {
    if (row.status !== RequestStatus.SETTLED || !validHash(row.txHash))
      continue;
    const ids = owners.get(row.txHash) ?? [];
    ids.push(row.id);
    owners.set(row.txHash, ids);
  }
  return new Set([...owners.values()].filter((ids) => ids.length > 1).flat());
}
