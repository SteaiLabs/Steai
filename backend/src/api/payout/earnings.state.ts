import { ServiceRequestStatus } from '@/api/provider/entities/service-request.entity';
import {
  PayoutBatchStatus,
  ReconciliationStatus,
} from './entities/payout-batch.entity';
import { PayoutStatus } from './entities/payout.entity';

/** Read-model classification, not a persisted payment/settlement status. */
export enum EarningsStatus {
  UNVERIFIED = 0,
  PENDING = 1,
  IN_PAYOUT = 2,
  PAID = 3,
  UNRESOLVED = 4,
  NOT_PAYABLE = 5,
}

export type EarningsEvidence = {
  status: number;
  reconciliationStatus: number;
  hasPayout: boolean;
  payoutStatus: number | null;
  batchStatus: number | null;
  batchReconciliationStatus: number | null;
};

export function earningsStatus(row: EarningsEvidence): EarningsStatus {
  // SETTLE_FAILED may be a legacy ambiguous submission. The read API never
  // loads private evidence, so it cannot assert complete absence of payment.
  if (
    [
      ServiceRequestStatus.SETTLING,
      ServiceRequestStatus.SETTLE_UNKNOWN,
      ServiceRequestStatus.SETTLE_FAILED,
    ].includes(row.status)
  ) {
    return EarningsStatus.UNRESOLVED;
  }
  if (
    ![
      ReconciliationStatus.PENDING,
      ReconciliationStatus.MATCHED,
      ReconciliationStatus.MISMATCH,
      ReconciliationStatus.NOT_FOUND,
    ].includes(row.reconciliationStatus)
  ) {
    return EarningsStatus.UNVERIFIED;
  }
  if (row.status !== ServiceRequestStatus.SETTLED) {
    return !row.hasPayout &&
      [
        ServiceRequestStatus.CREATED,
        ServiceRequestStatus.VERIFIED,
        ServiceRequestStatus.FORWARDED,
        ServiceRequestStatus.PROVIDER_FAILED,
        ServiceRequestStatus.PROVIDER_TIMEOUT,
        ServiceRequestStatus.EXPIRED,
      ].includes(row.status)
      ? EarningsStatus.NOT_PAYABLE
      : EarningsStatus.UNVERIFIED;
  }
  if (row.reconciliationStatus !== ReconciliationStatus.MATCHED) {
    return EarningsStatus.UNVERIFIED;
  }
  if (!row.hasPayout) return EarningsStatus.PENDING;
  if (
    row.payoutStatus === PayoutStatus.CONFIRMED &&
    row.batchStatus === PayoutBatchStatus.CONFIRMED &&
    row.batchReconciliationStatus === ReconciliationStatus.MATCHED
  ) {
    return EarningsStatus.PAID;
  }
  if (
    row.payoutStatus === PayoutStatus.PENDING &&
    [PayoutBatchStatus.PENDING, PayoutBatchStatus.SUBMITTED].includes(
      row.batchStatus,
    ) &&
    [
      ReconciliationStatus.PENDING,
      ReconciliationStatus.MATCHED,
      ReconciliationStatus.MISMATCH,
      ReconciliationStatus.NOT_FOUND,
    ].includes(row.batchReconciliationStatus)
  ) {
    return EarningsStatus.IN_PAYOUT;
  }
  // Missing, cross-provider, failed-but-still-linked, or future states are
  // withheld rather than treating a reservation as a completed payment.
  return EarningsStatus.UNVERIFIED;
}
