import { Networks } from '@stellar/stellar-sdk';

import {
  ServiceRequestEntity,
  ServiceRequestStatus as Status,
} from '@/api/provider/entities/service-request.entity';
import {
  contractId,
  paymentFixture,
} from '@/infra/stellar/__fixtures__/payment';
import { extractTransferAuth } from '@/infra/stellar/payment-auth';
import type { TransferAbsenceProof } from '@/infra/stellar/usdc-ledger.types';
import {
  hasCompleteAbsenceProof,
  isRetryableFailure,
  paymentAuthFromRequest,
} from './gateway-request.state';

async function fixture() {
  const f = await paymentFixture();
  const auth = extractTransferAuth(f.tx, contractId, Networks.TESTNET);
  const proof: TransferAbsenceProof = {
    version: 1,
    kind: 'transfer_absence',
    auth,
    observedAt: new Date().toISOString(),
    coverage: {
      startLedger: 100,
      targetLedger: 200,
      scannedThroughLedger: 200,
      oldestLedger: 1,
      latestLedger: 201,
      pages: 2,
      complete: true,
    },
  };
  const row = new ServiceRequestEntity({
    status: Status.SETTLE_FAILED,
    network: auth.network,
    payer: auth.payer,
    authNonce: auth.nonce,
    authExpirationLedger: String(auth.expirationLedger),
    startLedger: 100,
    payTo: auth.payTo,
    totalAmount: auth.amount,
    paymentHash: auth.paymentHash,
    signedAuthDigest: auth.signedAuthDigest,
    reconciliationProof: proof,
  });
  return { row, proof, auth };
}

describe('gateway request state', () => {
  it('keeps legacy/expired-auth settlement failures unknown unless full absence proof is persisted', async () => {
    const { row, auth } = await fixture();
    expect(paymentAuthFromRequest(row, contractId)).toEqual(auth);
    expect(hasCompleteAbsenceProof(row)).toBe(true);
    expect(isRetryableFailure(row)).toBe(true);
    row.reconciliationProof = null;
    expect(isRetryableFailure(row)).toBe(false);
    row.authExpirationLedger = '1';
    expect(isRetryableFailure(row)).toBe(false);
    row.status = Status.PROVIDER_TIMEOUT;
    expect(isRetryableFailure(row)).toBe(true);
    row.signedAuthDigest = null;
    expect(paymentAuthFromRequest(row, contractId)).toBeNull();
  });
  it.each([
    { complete: false },
    { scannedThroughLedger: 199 },
    { oldestLedger: 101 },
    { oldestLedger: undefined },
    { latestLedger: 200 },
    { startLedger: 101 },
    { targetLedger: 199 },
  ])(
    'refuses incomplete/stale/nonretained persisted coverage',
    async (coverage) => {
      const { row, proof } = await fixture();
      Object.assign(proof.coverage, coverage);
      expect(hasCompleteAbsenceProof(row)).toBe(false);
    },
  );
  it('binds persisted absence to exact auth identity, not merely expired nonce', async () => {
    const { row, proof } = await fixture();
    proof.auth = { ...proof.auth, signedAuthDigest: '0'.repeat(64) };
    expect(isRetryableFailure(row)).toBe(false);
  });
});
