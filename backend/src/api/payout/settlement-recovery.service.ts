import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { StrKey } from '@stellar/stellar-sdk';
import { Repository } from 'typeorm';

import {
  hasCompleteAbsenceProof,
  paymentAuthFromRequest,
} from '@/api/gateway/gateway-request.state';
import { GatewayRequestStore } from '@/api/gateway/gateway-request.store';
import {
  ServiceRequestEntity,
  ServiceRequestStatus as Status,
} from '@/api/provider/entities/service-request.entity';
import type { AllConfigType } from '@/config/config.type';
import {
  samePaymentAuth,
  type PaymentAuth,
} from '@/infra/stellar/payment-auth';
import { StellarService } from '@/infra/stellar/stellar.service';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import type {
  ScanCoverage,
  TransferAbsenceProof,
  TransferProof,
} from '@/infra/stellar/usdc-ledger.types';
import { X402Service } from '@/infra/x402/x402.service';
import { ReconciliationStatus } from './entities/payout-batch.entity';

const PAGE_SIZE = 100;
const UNCERTAIN = [Status.SETTLING, Status.SETTLE_UNKNOWN];
const BEFORE_SUBMIT = [Status.VERIFIED, Status.FORWARDED];

type RecoveryOutcome =
  'settled' | 'failed' | 'expired' | 'unresolved' | 'skipped' | 'raced';
export type SettlementRecoverySummary = Record<
  RecoveryOutcome | 'scanned',
  number
>;

/** Observation only: never resubmit payment auth or call the provider. */
@Injectable()
export class SettlementRecoveryService {
  constructor(
    @InjectRepository(ServiceRequestEntity)
    private readonly repository: Repository<ServiceRequestEntity>,
    private readonly requests: GatewayRequestStore,
    private readonly ledger: UsdcLedgerService,
    private readonly stellar: StellarService,
    private readonly x402: X402Service,
    private readonly config: ConfigService<AllConfigType>,
  ) {}

  async run(): Promise<SettlementRecoverySummary> {
    const startedAt = new Date();
    const cutoff = new Date(
      startedAt.getTime() -
        this.config.getOrThrow('x402.settleTimeoutMs', { infer: true }),
    );
    const summary: SettlementRecoverySummary = {
      scanned: 0,
      settled: 0,
      failed: 0,
      expired: 0,
      unresolved: 0,
      skipped: 0,
      raced: 0,
    };
    let afterId: string | undefined;
    for (;;) {
      // Keyset pagination: successful transitions remove rows from this query,
      // so OFFSET would skip work. Do not load cached bodies or capabilities.
      const query = this.repository
        .createQueryBuilder('request')
        .addSelect(['request.signedAuthDigest', 'request.reconciliationProof'])
        .where('request.createdAt <= :startedAt', { startedAt })
        .andWhere(
          '((request.status IN (:...uncertain) AND COALESCE(request.settlingAt, request.updatedAt) <= :cutoff) OR request.status IN (:...beforeSubmit) OR request.status = :legacyFailed)',
          {
            uncertain: UNCERTAIN,
            cutoff,
            beforeSubmit: BEFORE_SUBMIT,
            legacyFailed: Status.SETTLE_FAILED,
          },
        )
        .orderBy('request.id', 'ASC')
        .take(PAGE_SIZE);
      if (afterId) query.andWhere('request.id > :afterId', { afterId });
      const rows = await query.getMany();
      for (const row of rows) {
        summary.scanned++;
        try {
          summary[await this.recover(row, cutoff)]++;
        } catch {
          // No raw RPC/DB errors: they can contain signed evidence or bodies.
          // A lost DB acknowledgement is unresolved; the next run rereads state.
          summary.unresolved++;
        }
      }
      if (rows.length < PAGE_SIZE) return summary;
      afterId = rows[rows.length - 1].id;
    }
  }

  private async recover(
    row: ServiceRequestEntity,
    cutoff: Date,
  ): Promise<RecoveryOutcome> {
    // Week-1 failures are not known unpaid. Do not rewrite terminal legacy rows.
    if (row.status === Status.SETTLE_FAILED)
      return hasCompleteAbsenceProof(row) ? 'skipped' : 'unresolved';
    if (!UNCERTAIN.includes(row.status) && !BEFORE_SUBMIT.includes(row.status))
      return 'skipped';
    if (UNCERTAIN.includes(row.status)) {
      const settlingAt = (row.settlingAt ?? row.updatedAt)?.getTime();
      if (!Number.isFinite(settlingAt)) return 'unresolved';
      if (settlingAt > cutoff.getTime()) return 'skipped';
    }
    const auth = paymentAuthFromRequest(row, this.stellar.usdcContractId);
    if (!auth || !validIdentity(auth)) return 'unresolved';

    if (BEFORE_SUBMIT.includes(row.status)) {
      if (row.settlingAt || row.txHash) return 'unresolved';
      // getLatestLedger checks network + ledger close-time freshness. Neither
      // wall-clock age nor estimated ledger duration establishes auth expiry.
      const latest = await this.ledger.getLatestLedger();
      if (!positiveInteger(latest.sequence)) return 'unresolved';
      if (latest.sequence <= auth.expirationLedger) return 'skipped';
      return (await this.requests.transition(row.requestId, [row.status], {
        status: Status.EXPIRED,
        failureReason: 'authorization_expired_before_settlement',
      }))
        ? 'expired'
        : 'raced';
    }

    if (row.txHash && /^[a-f0-9]{64}$/i.test(row.txHash)) {
      // A failed lookup is not evidence of absence; a full scan may still prove
      // settlement (or retained absence) independently of this hint.
      let proof: TransferProof | null = null;
      try {
        proof = await this.ledger.getTransferProof(
          row.txHash.toLowerCase(),
          auth,
        );
      } catch {
        /* Fall back to the existing complete, paginated search. */
      }
      if (proof) return this.settle(row, auth, proof);
    }
    if (
      !positiveInteger(row.startLedger) ||
      row.startLedger > auth.expirationLedger
    )
      return 'unresolved';
    const result = await this.ledger.findTransfer(auth, row.startLedger);
    if (result.outcome === 'matched')
      return this.settle(row, auth, result.proof);
    if (result.outcome !== 'absent') return 'unresolved';

    const proof: TransferAbsenceProof = {
      version: 1,
      kind: 'transfer_absence',
      auth,
      coverage: result.coverage,
      observedAt: new Date().toISOString(),
    };
    if (
      !validCoverage(result.coverage, auth) ||
      !hasCompleteAbsenceProof(
        new ServiceRequestEntity({ ...row, reconciliationProof: proof }),
      )
    )
      return 'unresolved';
    // findTransfer checks every page's freshness/retention. Check a fresh tip
    // again before declaring absence; stale/unavailable/regressing RPC is unknown.
    const latest = await this.ledger.getLatestLedger();
    if (
      !positiveInteger(latest.sequence) ||
      latest.sequence < result.coverage.latestLedger!
    )
      return 'unresolved';
    const now = new Date();
    return (await this.requests.transition(row.requestId, [row.status], {
      status: Status.SETTLE_FAILED,
      reconciliationStatus: ReconciliationStatus.NOT_FOUND,
      reconciliationProof: proof,
      reconciledAt: now,
      failureReason: 'transfer_absent_after_authorization_expiry',
    }))
      ? 'failed'
      : 'raced';
  }

  private async settle(
    row: ServiceRequestEntity,
    auth: PaymentAuth,
    proof: TransferProof,
  ): Promise<RecoveryOutcome> {
    // The ledger helper validates XDR/events. Bind its evidence to this row;
    // never turn a mismatched/malformed result into a negative conclusion.
    if (
      proof.version !== 1 ||
      proof.network !== auth.network ||
      !samePaymentAuth(proof.auth, auth) ||
      !/^[a-f0-9]{64}$/.test(proof.txHash)
    )
      return 'unresolved';
    const now = new Date();
    return (await this.requests.transition(row.requestId, [row.status], {
      status: Status.SETTLED,
      txHash: proof.txHash,
      settledAt: now,
      reconciliationStatus: ReconciliationStatus.MATCHED,
      reconciliationProof: proof,
      reconciledAt: now,
      failureReason: null,
      paymentResponse: this.x402.encodePaymentResponse({
        success: true,
        transaction: proof.txHash,
        network: auth.network,
        payer: auth.payer,
      }),
    }))
      ? 'settled'
      : 'raced';
  }
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function validIdentity(auth: PaymentAuth): boolean {
  // Persisted/legacy rows can be incomplete even though newly admitted auth is
  // validated by x402. Never use malformed scan filters to establish absence.
  return (
    StrKey.isValidEd25519PublicKey(auth.payer) &&
    StrKey.isValidEd25519PublicKey(auth.payTo) &&
    /^[a-f0-9]{64}$/.test(auth.paymentHash) &&
    samePaymentAuth(auth, auth) &&
    /^-?\d+$/.test(auth.nonce) &&
    String(BigInt(auth.nonce)) === auth.nonce &&
    BigInt(auth.nonce) >= -9223372036854775808n &&
    BigInt(auth.nonce) <= 9223372036854775807n &&
    /^[1-9]\d*$/.test(auth.amount) &&
    BigInt(auth.amount) <= 9223372036854775807n &&
    auth.expirationLedger <= 4294967295
  );
}

function validCoverage(coverage: ScanCoverage, auth: PaymentAuth): boolean {
  return (
    positiveInteger(coverage.pages) &&
    positiveInteger(coverage.latestLedger) &&
    positiveInteger(coverage.scannedThroughLedger) &&
    coverage.targetLedger === auth.expirationLedger &&
    coverage.scannedThroughLedger === coverage.targetLedger &&
    coverage.latestLedger > auth.expirationLedger
  );
}
