import { ConfigService } from '@nestjs/config';
import { Networks } from '@stellar/stellar-sdk';

import { hasCompleteAbsenceProof } from '@/api/gateway/gateway-request.state';
import {
  ServiceRequestEntity,
  ServiceRequestStatus as Status,
} from '@/api/provider/entities/service-request.entity';
import type { Uuid } from '@/common/types/common.type';
import {
  contractId,
  paymentFixture,
} from '@/infra/stellar/__fixtures__/payment';
import { extractTransferAuth } from '@/infra/stellar/payment-auth';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import type {
  ScanCoverage,
  TransferAbsenceProof,
} from '@/infra/stellar/usdc-ledger.types';
import { X402Service } from '@/infra/x402/x402.service';
import { ReconciliationStatus } from './entities/payout-batch.entity';
import { SettlementRecoveryService } from './settlement-recovery.service';

const NOW = new Date('2026-11-03T09:00:00.000Z');
const TIMEOUT = 35_000;

async function setup(overrides: Partial<ServiceRequestEntity> = {}) {
  const f = await paymentFixture();
  const auth = extractTransferAuth(f.tx, contractId, Networks.TESTNET);
  const row = new ServiceRequestEntity({
    id: '00000000-0000-4000-8000-000000000001' as Uuid,
    requestId: 'request-1',
    createdAt: new Date(NOW.getTime() - 120_000),
    updatedAt: new Date(NOW.getTime() - 60_000),
    status: Status.SETTLE_UNKNOWN,
    settlingAt: new Date(NOW.getTime() - TIMEOUT - 1),
    network: auth.network,
    payer: auth.payer,
    authNonce: auth.nonce,
    authExpirationLedger: String(auth.expirationLedger),
    startLedger: 100,
    payTo: auth.payTo,
    totalAmount: auth.amount,
    paymentHash: auth.paymentHash,
    signedAuthDigest: auth.signedAuthDigest,
    txHash: f.transaction.txHash,
    responseBody: { private: 'purchased result' },
    responseStatusCode: 200,
    resultTokenHash: 'a'.repeat(64),
    reconciliationStatus: ReconciliationStatus.PENDING,
    failureReason: 'settlement_outcome_unknown',
    ...overrides,
  });
  const config = new ConfigService({
    x402: { settleTimeoutMs: TIMEOUT, gatewayTreasuryAddress: auth.payTo },
    payout: {},
  });
  const stellar = {
    networkPassphrase: Networks.TESTNET,
    usdcContractId: contractId,
  };
  // Existing helper/fixture constructs genuine proof; recovery never decodes XDR.
  const proof = new UsdcLedgerService(
    stellar as never,
    config as never,
  ).proveTransfer(f.transaction, auth)!;
  const coverage: ScanCoverage = {
    startLedger: 100,
    targetLedger: auth.expirationLedger,
    scannedThroughLedger: auth.expirationLedger,
    oldestLedger: 1,
    latestLedger: auth.expirationLedger + 1,
    latestLedgerCloseTime: String(NOW.getTime() / 1000),
    complete: true,
    pages: 2,
  };
  const ledger = {
    getTransferProof: jest.fn().mockResolvedValue(null),
    findTransfer: jest.fn().mockResolvedValue({ outcome: 'unknown', coverage }),
    getLatestLedger: jest.fn().mockResolvedValue({
      sequence: 201,
      closeTime: String(NOW.getTime() / 1000),
    }),
  };
  const requests = {
    transition: jest.fn(
      async (
        requestId: string,
        from: Status[],
        patch: Partial<ServiceRequestEntity>,
      ) => {
        if (requestId !== row.requestId || !from.includes(row.status))
          return false;
        Object.assign(row, patch);
        return true;
      },
    ),
  };
  const query = {
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest
      .fn()
      .mockImplementation(async () => [new ServiceRequestEntity({ ...row })]),
  };
  const repository = { createQueryBuilder: jest.fn().mockReturnValue(query) };
  const x402 = {
    encodePaymentResponse: jest.fn(X402Service.prototype.encodePaymentResponse),
    settlePayment: jest.fn(),
  };
  const service = new SettlementRecoveryService(
    repository as never,
    requests as never,
    ledger as never,
    stellar as never,
    x402 as never,
    config as never,
  );
  return {
    service,
    row,
    auth,
    proof,
    coverage,
    ledger,
    requests,
    query,
    repository,
    x402,
  };
}

describe('SettlementRecoveryService', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(NOW));
  afterEach(() => jest.useRealTimers());

  it.each([Status.SETTLING, Status.SETTLE_UNKNOWN])(
    'recovers status %s from a confirmed hint, preserving result and capability',
    async (status) => {
      const s = await setup({ status });
      s.ledger.getTransferProof.mockResolvedValue(s.proof);
      expect(await s.service.run()).toEqual({
        scanned: 1,
        settled: 1,
        failed: 0,
        expired: 0,
        unresolved: 0,
        skipped: 0,
        raced: 0,
      });
      expect(s.ledger.getTransferProof).toHaveBeenCalledWith(
        s.row.txHash,
        s.auth,
      );
      expect(s.ledger.findTransfer).not.toHaveBeenCalled();
      expect(s.requests.transition).toHaveBeenCalledWith(
        'request-1',
        [status],
        {
          status: Status.SETTLED,
          txHash: s.proof.txHash,
          settledAt: NOW,
          reconciliationStatus: ReconciliationStatus.MATCHED,
          reconciliationProof: s.proof,
          reconciledAt: NOW,
          failureReason: null,
          paymentResponse: expect.any(String),
        },
      );
      expect(
        JSON.parse(Buffer.from(s.row.paymentResponse!, 'base64').toString()),
      ).toEqual({
        success: true,
        transaction: s.proof.txHash,
        network: s.auth.network,
        payer: s.auth.payer,
      });
      expect(s.row.responseBody).toEqual({ private: 'purchased result' });
      expect(s.row.responseStatusCode).toBe(200);
      expect(s.row.resultTokenHash).toBe('a'.repeat(64));
      expect(s.x402.settlePayment).not.toHaveBeenCalled();
    },
  );

  it.each([null, 'malformed', 'B'.repeat(64)])(
    'scans when hint %s is missing, invalid, or unconfirmed',
    async (txHash) => {
      const s = await setup({ txHash });
      s.ledger.findTransfer.mockResolvedValue({
        outcome: 'matched',
        proof: s.proof,
        coverage: s.coverage,
      });
      expect(await s.service.run()).toMatchObject({ settled: 1 });
      expect(s.ledger.findTransfer).toHaveBeenCalledWith(s.auth, 100);
      if (txHash?.length === 64)
        expect(s.ledger.getTransferProof).toHaveBeenCalledWith(
          txHash.toLowerCase(),
          s.auth,
        );
      else expect(s.ledger.getTransferProof).not.toHaveBeenCalled();
      expect(s.row.txHash).toBe(s.proof.txHash);
    },
  );

  it('can use independently confirmed search evidence when hint RPC fails', async () => {
    const s = await setup();
    s.ledger.getTransferProof.mockRejectedValue(new Error('RPC unavailable'));
    s.ledger.findTransfer.mockResolvedValue({
      outcome: 'matched',
      proof: s.proof,
      coverage: s.coverage,
    });
    expect(await s.service.run()).toMatchObject({ settled: 1 });
  });

  it.each(['hint', 'scan'])(
    'rejects mismatched %s proof without inferring absence',
    async (source) => {
      const s = await setup();
      const wrong = { ...s.proof, auth: { ...s.auth, nonce: '999' } };
      if (source === 'hint') s.ledger.getTransferProof.mockResolvedValue(wrong);
      else
        s.ledger.findTransfer.mockResolvedValue({
          outcome: 'matched',
          proof: wrong,
          coverage: s.coverage,
        });
      expect(await s.service.run()).toMatchObject({ unresolved: 1 });
      expect(s.requests.transition).not.toHaveBeenCalled();
    },
  );

  it('atomically persists identity-bound retained absence and only then becomes retryable', async () => {
    const s = await setup();
    s.ledger.findTransfer.mockResolvedValue({
      outcome: 'absent',
      coverage: s.coverage,
    });
    expect(await s.service.run()).toMatchObject({ failed: 1, unresolved: 0 });
    const proof: TransferAbsenceProof = {
      version: 1,
      kind: 'transfer_absence',
      auth: s.auth,
      coverage: s.coverage,
      observedAt: NOW.toISOString(),
    };
    expect(s.requests.transition).toHaveBeenCalledWith(
      'request-1',
      [Status.SETTLE_UNKNOWN],
      {
        status: Status.SETTLE_FAILED,
        reconciliationStatus: ReconciliationStatus.NOT_FOUND,
        reconciliationProof: proof,
        reconciledAt: NOW,
        failureReason: 'transfer_absent_after_authorization_expiry',
      },
    );
    expect(hasCompleteAbsenceProof(s.row)).toBe(true);
    expect(s.row.responseBody).toEqual({ private: 'purchased result' });
    expect(s.row.resultTokenHash).toBe('a'.repeat(64));
    expect(s.x402.settlePayment).not.toHaveBeenCalled();
  });

  it.each<Partial<ScanCoverage>>([
    { complete: false },
    { startLedger: 101 },
    { scannedThroughLedger: 199 },
    { scannedThroughLedger: Infinity },
    { targetLedger: 199 },
    { targetLedger: 201 },
    { latestLedger: 200 },
    { latestLedger: undefined },
    { latestLedger: Infinity },
    { oldestLedger: 101 },
    { oldestLedger: undefined },
    { oldestLedger: 0 },
    { pages: 0 },
    { pages: 1.5 },
  ])(
    'refuses incomplete/malformed/unbound absence coverage: %j',
    async (change) => {
      const s = await setup();
      s.ledger.findTransfer.mockResolvedValue({
        outcome: 'absent',
        coverage: { ...s.coverage, ...change },
      });
      expect(await s.service.run()).toMatchObject({ unresolved: 1, failed: 0 });
      expect(s.requests.transition).not.toHaveBeenCalled();
    },
  );

  it.each([
    'outside_retention',
    'page_limit',
    'unresolved_candidate',
    'authorization_still_live',
    'stale_or_inconsistent_rpc',
  ])('leaves unknown %s nonterminal even with expired auth', async (reason) => {
    const s = await setup();
    s.ledger.findTransfer.mockResolvedValue({
      outcome: 'unknown',
      coverage: { ...s.coverage, reason },
    });
    expect(await s.service.run()).toMatchObject({ unresolved: 1 });
    expect(s.requests.transition).not.toHaveBeenCalled();
    expect(s.row.status).toBe(Status.SETTLE_UNKNOWN);
  });

  it.each(['RPC', 'DB'])(
    'leaves %s errors unresolved, without an alternative terminal write',
    async (source) => {
      const s = await setup();
      if (source === 'RPC')
        s.ledger.findTransfer.mockRejectedValue(new Error('unavailable'));
      else {
        s.ledger.getTransferProof.mockResolvedValue(s.proof);
        s.requests.transition.mockRejectedValue(
          new Error('lost acknowledgement'),
        );
      }
      expect(await s.service.run()).toMatchObject({
        unresolved: 1,
        settled: 0,
        failed: 0,
      });
      expect(s.requests.transition).toHaveBeenCalledTimes(
        source === 'RPC' ? 0 : 1,
      );
      expect(s.row.status).toBe(Status.SETTLE_UNKNOWN);
    },
  );

  it.each([Status.SETTLING, Status.SETTLE_UNKNOWN])(
    'does not inspect recent status %s before the configured cutoff',
    async (status) => {
      const s = await setup({
        status,
        settlingAt: new Date(NOW.getTime() - TIMEOUT + 1),
      });
      expect(await s.service.run()).toMatchObject({ skipped: 1 });
      expect(s.ledger.getTransferProof).not.toHaveBeenCalled();
      expect(s.ledger.findTransfer).not.toHaveBeenCalled();
      expect(s.query.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('request.settlingAt'),
        expect.objectContaining({
          cutoff: new Date(NOW.getTime() - TIMEOUT),
          uncertain: [Status.SETTLING, Status.SETTLE_UNKNOWN],
        }),
      );
    },
  );

  it('uses conservative updatedAt fallback for missing settlingAt; does not invent timestamps', async () => {
    const s = await setup({ settlingAt: null });
    s.ledger.getTransferProof.mockResolvedValue(s.proof);
    expect(await s.service.run()).toMatchObject({ settled: 1 });
    const malformed = await setup({
      settlingAt: null,
      updatedAt: new Date(NaN),
    });
    expect(await malformed.service.run()).toMatchObject({ unresolved: 1 });
    expect(malformed.ledger.findTransfer).not.toHaveBeenCalled();
  });

  it.each<Partial<ServiceRequestEntity>>([
    { network: 'stellar:pubnet' },
    { payer: null },
    { payer: 'not-a-wallet' },
    { payTo: null },
    { authNonce: null },
    { authNonce: '1.5' },
    { authNonce: '9223372036854775808' },
    { authNonce: '-0' },
    { authExpirationLedger: null },
    { authExpirationLedger: '0' },
    { authExpirationLedger: 'invalid' },
    { authExpirationLedger: '4294967296' },
    { paymentHash: null },
    { paymentHash: 'bad' },
    { signedAuthDigest: null },
    { signedAuthDigest: 'bad' },
    { totalAmount: '0' },
    { totalAmount: '9223372036854775808' },
    { totalAmount: '0.01' },
  ])('reports malformed/legacy identity unresolved: %j', async (change) => {
    const s = await setup(change);
    s.ledger.findTransfer.mockResolvedValue({
      outcome: 'absent',
      coverage: s.coverage,
    });
    expect(await s.service.run()).toMatchObject({ unresolved: 1 });
    expect(s.ledger.getTransferProof).not.toHaveBeenCalled();
    expect(s.ledger.findTransfer).not.toHaveBeenCalled();
    expect(s.requests.transition).not.toHaveBeenCalled();
  });

  it.each([null, 0, 201, NaN])(
    'cannot scan without a valid admission start ledger: %s',
    async (startLedger) => {
      const s = await setup({ startLedger });
      expect(await s.service.run()).toMatchObject({ unresolved: 1 });
      expect(s.ledger.findTransfer).not.toHaveBeenCalled();
      expect(s.requests.transition).not.toHaveBeenCalled();
    },
  );

  it('can prove positive settlement without a scan start or a legacy result token', async () => {
    const s = await setup({ startLedger: null, resultTokenHash: null });
    s.ledger.getTransferProof.mockResolvedValue(s.proof);
    expect(await s.service.run()).toMatchObject({ settled: 1 });
    expect(s.row.resultTokenHash).toBeNull();
  });

  it('reports legacy SETTLE_FAILED without complete proof as unresolved, never unpaid', async () => {
    const s = await setup({
      status: Status.SETTLE_FAILED,
      reconciliationProof: null,
    });
    expect(await s.service.run()).toMatchObject({ unresolved: 1, failed: 0 });
    expect(s.ledger.findTransfer).not.toHaveBeenCalled();
    expect(s.requests.transition).not.toHaveBeenCalled();
    s.row.reconciliationProof = { version: 1, kind: 'transfer_absence' };
    expect(await s.service.run()).toMatchObject({ unresolved: 1 });
    s.row.reconciliationProof = {
      version: 1,
      kind: 'transfer_absence',
      auth: s.auth,
      coverage: s.coverage,
      observedAt: NOW.toISOString(),
    };
    expect(await s.service.run()).toMatchObject({ skipped: 1, unresolved: 0 });
  });

  it.each([Status.VERIFIED, Status.FORWARDED])(
    'expires only pre-submit status %s using a fresh ledger',
    async (status) => {
      const s = await setup({ status, settlingAt: null, txHash: null });
      expect(await s.service.run()).toMatchObject({ expired: 1 });
      expect(s.requests.transition).toHaveBeenCalledWith(
        'request-1',
        [status],
        {
          status: Status.EXPIRED,
          failureReason: 'authorization_expired_before_settlement',
        },
      );
      expect(s.ledger.findTransfer).not.toHaveBeenCalled();
      expect(s.ledger.getTransferProof).not.toHaveBeenCalled();
    },
  );

  it.each([199, 200])(
    'does not guess pre-submit expiry at ledger %s',
    async (sequence) => {
      const s = await setup({
        status: Status.FORWARDED,
        settlingAt: null,
        txHash: null,
      });
      s.ledger.getLatestLedger.mockResolvedValue({ sequence });
      expect(await s.service.run()).toMatchObject({ skipped: 1, expired: 0 });
      expect(s.requests.transition).not.toHaveBeenCalled();
    },
  );

  it.each(['pre-submit', 'absence'])(
    'does not terminalize %s when fresh latest ledger is unavailable',
    async (source) => {
      const s = await setup(
        source === 'pre-submit'
          ? { status: Status.FORWARDED, settlingAt: null, txHash: null }
          : {},
      );
      s.ledger.findTransfer.mockResolvedValue({
        outcome: 'absent',
        coverage: s.coverage,
      });
      // UsdcLedgerService rejects stale RPC close time, network errors, and downtime.
      s.ledger.getLatestLedger.mockRejectedValue(
        new Error('RPC ledger is stale'),
      );
      expect(await s.service.run()).toMatchObject({
        unresolved: 1,
        failed: 0,
        expired: 0,
      });
      expect(s.requests.transition).not.toHaveBeenCalled();
    },
  );

  it.each([200, NaN])(
    'rejects a regressing or invalid latest ledger %s after absence',
    async (sequence) => {
      const s = await setup();
      s.ledger.findTransfer.mockResolvedValue({
        outcome: 'absent',
        coverage: s.coverage,
      });
      s.ledger.getLatestLedger.mockResolvedValue({ sequence });
      expect(await s.service.run()).toMatchObject({ unresolved: 1 });
      expect(s.requests.transition).not.toHaveBeenCalled();
    },
  );

  it('never expires a pre-submit row with contradictory submission markers', async () => {
    const s = await setup({ status: Status.FORWARDED });
    expect(await s.service.run()).toMatchObject({ unresolved: 1 });
    expect(s.requests.transition).not.toHaveBeenCalled();
  });

  it.each(['matched', 'absent', 'expired'])(
    'handles concurrent %s recovery with one CAS winner',
    async (outcome) => {
      const s = await setup(
        outcome === 'expired'
          ? { status: Status.FORWARDED, settlingAt: null, txHash: null }
          : {},
      );
      if (outcome === 'matched')
        s.ledger.getTransferProof.mockResolvedValue(s.proof);
      if (outcome === 'absent')
        s.ledger.findTransfer.mockResolvedValue({
          outcome: 'absent',
          coverage: s.coverage,
        });
      const results = await Promise.all([s.service.run(), s.service.run()]);
      const key =
        outcome === 'matched'
          ? 'settled'
          : outcome === 'absent'
            ? 'failed'
            : 'expired';
      expect(results.reduce((total, result) => total + result[key], 0)).toBe(1);
      expect(results.reduce((total, result) => total + result.raced, 0)).toBe(
        1,
      );
      expect(s.x402.settlePayment).not.toHaveBeenCalled();
    },
  );

  it('cannot downgrade a gateway settlement that wins while a negative scan is in flight', async () => {
    const s = await setup();
    s.ledger.findTransfer.mockImplementation(async () => {
      s.row.status = Status.SETTLED;
      s.row.reconciliationProof = s.proof;
      return { outcome: 'absent', coverage: s.coverage };
    });
    expect(await s.service.run()).toMatchObject({ raced: 1, failed: 0 });
    expect(s.row.status).toBe(Status.SETTLED);
    expect(s.row.reconciliationProof).toBe(s.proof);
  });

  it('cannot expire a request that starts settlement concurrently', async () => {
    const s = await setup({
      status: Status.FORWARDED,
      settlingAt: null,
      txHash: null,
    });
    s.ledger.getLatestLedger.mockImplementation(async () => {
      s.row.status = Status.SETTLING;
      return { sequence: 201 };
    });
    expect(await s.service.run()).toMatchObject({ raced: 1, expired: 0 });
    expect(s.row.status).toBe(Status.SETTLING);
  });

  it('paginates bounded queries by immutable ID rather than skipping transitioned rows', async () => {
    const s = await setup();
    const firstPage = Array.from(
      { length: 100 },
      (_, i) =>
        new ServiceRequestEntity({
          ...s.row,
          id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}` as Uuid,
          requestId: `request-${i + 1}`,
        }),
    );
    s.query.getMany.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([
      new ServiceRequestEntity({
        ...s.row,
        id: '00000000-0000-4000-8000-000000000101' as Uuid,
      }),
    ]);
    s.ledger.getTransferProof.mockResolvedValue(s.proof);
    s.requests.transition.mockResolvedValue(true);
    expect(await s.service.run()).toMatchObject({ scanned: 101, settled: 101 });
    expect(s.query.take.mock.calls).toEqual([[100], [100]]);
    expect(s.query.orderBy).toHaveBeenCalledWith('request.id', 'ASC');
    expect(s.query.andWhere).toHaveBeenCalledWith('request.id > :afterId', {
      afterId: firstPage[99].id,
    });
    expect(s.query.where).toHaveBeenCalledWith(
      'request.createdAt <= :startedAt',
      { startedAt: NOW },
    );
    expect(s.query.addSelect).toHaveBeenCalledWith([
      'request.signedAuthDigest',
      'request.reconciliationProof',
    ]);
  });

  it('isolates a malformed row so later rows can still recover', async () => {
    const s = await setup();
    s.query.getMany.mockResolvedValueOnce([
      new ServiceRequestEntity({ ...s.row, signedAuthDigest: null }),
      new ServiceRequestEntity({ ...s.row }),
    ]);
    s.ledger.getTransferProof.mockResolvedValue(s.proof);
    expect(await s.service.run()).toMatchObject({
      scanned: 2,
      unresolved: 1,
      settled: 1,
    });
  });
});
