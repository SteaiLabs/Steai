import {
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import {
  samePaymentAuth,
  type PaymentAuth,
} from '@/infra/stellar/payment-auth';
import type { TransferAbsenceProof } from '@/infra/stellar/usdc-ledger.types';

export function paymentAuthFromRequest(
  row: ServiceRequestEntity,
  contractId: string,
): PaymentAuth | null {
  const expirationLedger = Number(row.authExpirationLedger);
  if (
    row.network !== 'stellar:testnet' ||
    !row.payer ||
    !row.authNonce ||
    !row.payTo ||
    !row.paymentHash ||
    !row.signedAuthDigest ||
    !Number.isSafeInteger(expirationLedger) ||
    expirationLedger <= 0
  )
    return null;
  return {
    network: row.network,
    payer: row.payer,
    nonce: row.authNonce,
    expirationLedger,
    amount: row.totalAmount,
    payTo: row.payTo,
    paymentHash: row.paymentHash,
    signedAuthDigest: row.signedAuthDigest,
    contractId,
  };
}

/** Only server-written coverage evidence can make SETTLE_FAILED retryable.
 * Old Week-1 failure rows without proof stay unknown, even after auth expiration.
 */
export function hasCompleteAbsenceProof(row: ServiceRequestEntity): boolean {
  try {
    const proof = row.reconciliationProof as TransferAbsenceProof | null;
    if (!proof || proof.version !== 1 || proof.kind !== 'transfer_absence')
      return false;
    const auth = paymentAuthFromRequest(row, proof.auth.contractId);
    const coverage = proof.coverage;
    return (
      !!auth &&
      samePaymentAuth(proof.auth, auth) &&
      coverage.complete === true &&
      Number.isSafeInteger(row.startLedger) &&
      (row.startLedger ?? 0) > 0 &&
      coverage.startLedger === row.startLedger &&
      coverage.scannedThroughLedger >= auth.expirationLedger &&
      coverage.targetLedger >= auth.expirationLedger &&
      (coverage.latestLedger ?? 0) > auth.expirationLedger &&
      Number.isSafeInteger(coverage.oldestLedger) &&
      (coverage.oldestLedger ?? 0) > 0 &&
      (coverage.oldestLedger ?? Infinity) <= coverage.startLedger
    );
  } catch {
    return false;
  }
}

export function isRetryableFailure(row: ServiceRequestEntity): boolean {
  return (
    [
      ServiceRequestStatus.PROVIDER_FAILED,
      ServiceRequestStatus.PROVIDER_TIMEOUT,
      ServiceRequestStatus.EXPIRED,
    ].includes(row.status) ||
    (row.status === ServiceRequestStatus.SETTLE_FAILED &&
      hasCompleteAbsenceProof(row))
  );
}
