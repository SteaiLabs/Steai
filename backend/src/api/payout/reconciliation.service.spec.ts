import { ConfigService } from '@nestjs/config';
import {
  Account,
  Asset,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';

import {
  RequestSnapshotSource,
  ServiceRequestStatus as RequestStatus,
  ServiceRequestEntity,
} from '@/api/provider/entities/service-request.entity';
import type { Uuid } from '@/common/types/common.type';
import {
  asset,
  contractId,
  otherKey,
  paymentFixture,
  treasuryKey,
} from '@/infra/stellar/__fixtures__/payment';
import { extractTransferAuth } from '@/infra/stellar/payment-auth';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import {
  PayoutBatchEntity,
  PayoutBatchStatus,
  ReconciliationStatus as Status,
} from './entities/payout-batch.entity';
import { PayoutEntity, PayoutStatus } from './entities/payout.entity';
import { ReconciliationRunEntity } from './entities/reconciliation-run.entity';
import {
  ReconciliationService,
  TREASURY_ADVISORY_LOCK,
} from './reconciliation.service';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;

function repository<T extends { id: string }>(rows: T[]) {
  const queries: Record<string, jest.Mock>[] = [];
  return {
    queries,
    createQueryBuilder: jest.fn(() => {
      let afterId = '';
      const query = {
        orderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn((_, params) => {
          afterId = params.afterId;
          return query;
        }),
        getMany: jest.fn(async () =>
          rows.filter((row) => row.id > afterId).slice(0, 100),
        ),
      };
      queries.push(query);
      return query;
    }),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => ({ ...value, id: id(99) })),
  };
}

async function setup() {
  const fixture = await paymentFixture();
  const auth = extractTransferAuth(fixture.tx, contractId, Networks.TESTNET);
  const row = new ServiceRequestEntity({
    id: id(1),
    requestId: 'request-1',
    serviceId: id(2),
    providerUserId: id(3),
    payoutWallet: otherKey.publicKey(),
    network: auth.network,
    payer: auth.payer,
    payTo: auth.payTo,
    authNonce: auth.nonce,
    authExpirationLedger: String(auth.expirationLedger),
    paymentHash: auth.paymentHash,
    signedAuthDigest: auth.signedAuthDigest,
    status: RequestStatus.SETTLED,
    providerAmount: '100000',
    feeAmount: '10000',
    totalAmount: auth.amount,
    txHash: fixture.transaction.txHash,
    snapshotSource: RequestSnapshotSource.CAPTURED,
    reconciliationStatus: Status.PENDING,
    responseBody: { secret: 'never-export-provider-body' },
    resultTokenHash: 'never-export-token',
    paymentResponse: 'never-export-payment-response',
  });
  const rows = [row];
  const batches: PayoutBatchEntity[] = [];
  const payouts: PayoutEntity[] = [];
  const requestRepository = repository(rows);
  const batchRepository = repository(batches);
  const payoutRepository = repository(payouts);
  const runRepository = repository<ReconciliationRunEntity>([]);
  const repositories = new Map<unknown, unknown>([
    [ServiceRequestEntity, requestRepository],
    [PayoutBatchEntity, batchRepository],
    [PayoutEntity, payoutRepository],
    [ReconciliationRunEntity, runRepository],
  ]);
  const runner = {
    connect: jest.fn(),
    query: jest.fn().mockResolvedValue([]),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn().mockResolvedValue(undefined),
    isTransactionActive: true,
    manager: { getRepository: jest.fn((entity) => repositories.get(entity)) },
  };
  const client = {
    getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.TESTNET }),
    getLatestLedger: jest.fn().mockImplementation(async () => ({
      sequence: 201,
      closeTime: String(Math.floor(Date.now() / 1000)),
    })),
    getTransaction: jest.fn().mockResolvedValue(fixture.transaction),
    sendTransaction: jest.fn(),
  };
  const stellar = {
    rpc: client,
    networkPassphrase: Networks.TESTNET,
    usdcContractId: contractId,
    usdcAsset: asset,
    explorerUrl: {
      tx: (hash: string) =>
        `https://stellar.expert/explorer/testnet/tx/${hash}`,
    },
  };
  const ledger = new UsdcLedgerService(
    stellar as never,
    new ConfigService({
      payout: {},
      x402: { gatewayTreasuryAddress: treasuryKey.publicKey() },
    }) as never,
  );
  const balance = jest
    .spyOn(ledger, 'getTreasuryBalance')
    .mockResolvedValue({ amount: '500000', ledger: 201 });
  const proof = ledger.proveTransfer(fixture.transaction, auth)!;
  const service = new ReconciliationService(
    { createQueryRunner: () => runner } as never,
    ledger,
    stellar as never,
  );
  return {
    fixture,
    auth,
    row,
    rows,
    batches,
    payouts,
    requestRepository,
    batchRepository,
    payoutRepository,
    runRepository,
    runner,
    client,
    stellar,
    ledger,
    balance,
    proof,
    service,
  };
}

async function withPayout(s: Awaited<ReturnType<typeof setup>>) {
  const tx = new TransactionBuilder(
    new Account(treasuryKey.publicKey(), '10'),
    { fee: '100', networkPassphrase: Networks.TESTNET },
  )
    .addOperation(
      Operation.payment({
        destination: otherKey.publicKey(),
        asset,
        amount: '0.01',
      }),
    )
    .setTimeout(300)
    .build();
  tx.sign(treasuryKey);
  const transaction = {
    ...s.fixture.transaction,
    envelopeXdr: tx.toEnvelope(),
    txHash: Buffer.from(tx.hash()).toString('hex'),
  };
  const payout = Object.assign(new PayoutEntity(), {
    id: id(10),
    batchId: id(11),
    providerUserId: s.row.providerUserId,
    payoutWallet: s.row.payoutWallet,
    amount: '100000',
    requestCount: 1,
    status: PayoutStatus.CONFIRMED,
  });
  const batch = Object.assign(new PayoutBatchEntity(), {
    id: payout.batchId,
    network: 'stellar:testnet',
    status: PayoutBatchStatus.CONFIRMED,
    txHash: transaction.txHash,
    envelopeXdr: tx.toXDR(),
    opCount: 1,
    totalAmount: '100000',
    startLedger: 100,
    maxTime: '300',
    reconciliationStatus: Status.PENDING,
  });
  s.row.payoutId = payout.id;
  s.row.reconciliationProof = s.proof;
  s.row.reconciliationStatus = Status.MATCHED;
  s.batches.push(batch);
  s.payouts.push(payout);
  s.client.getTransaction.mockResolvedValue(transaction);
  return { batch, payout, transaction, tx };
}

describe('ReconciliationService', () => {
  it('matches exact transfer and split; persists a sanitized report under a consistent snapshot and shared treasury lock', async () => {
    const s = await setup();
    const report = await s.service.run();
    expect(s.row.reconciliationStatus).toBe(Status.MATCHED);
    expect(report.totals).toMatchObject({
      received: '110000',
      fees: '10000',
      paid: '0',
      unpaidLiabilities: '100000',
      treasuryBalance: '500000',
      surplus: '400000',
      shortfall: '0',
    });
    expect(report.coverage.complete).toBe(true);
    expect(report.counts.matched).toBe(1);
    expect(report.issues).toEqual([]); // unrelated deposits/fees are surplus, not mismatch
    expect(s.runner.query.mock.calls).toEqual([
      [
        'SELECT pg_advisory_lock(hashtextextended($1, 0))',
        [TREASURY_ADVISORY_LOCK],
      ],
      [
        'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
        [TREASURY_ADVISORY_LOCK],
      ],
    ]);
    expect(s.runner.startTransaction).toHaveBeenCalledWith('REPEATABLE READ');
    expect(s.runner.query.mock.invocationCallOrder[0]).toBeLessThan(
      s.runner.startTransaction.mock.invocationCallOrder[0],
    );
    expect(s.runner.commitTransaction).toHaveBeenCalled();
    expect(s.runner.release).toHaveBeenCalled();
    expect(s.runRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ counts: report.counts, totals: report.totals }),
    );
    for (const output of [report, s.runRepository.save.mock.calls[0][0]]) {
      const serialized = JSON.stringify(output);
      expect(serialized).not.toContain('never-export');
      expect(serialized).not.toContain(s.auth.signedAuthDigest);
      expect(serialized).not.toContain('envelopeXdr');
      expect(serialized).not.toContain('paymentResponse');
    }
    const patch = s.requestRepository.update.mock.calls[0][1];
    expect(patch).not.toHaveProperty('responseBody');
    expect(patch).not.toHaveProperty('resultTokenHash');
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
  });

  it.each([Status.PENDING, Status.MATCHED])(
    'uses valid durable proof for status %s without transaction RPC, including after retention',
    async (status) => {
      const s = await setup();
      s.row.reconciliationStatus = status;
      s.row.reconciliationProof = s.proof;
      s.client.getTransaction.mockRejectedValue(new Error('outside retention'));
      expect((await s.service.run()).counts.matched).toBe(1);
      expect(s.client.getTransaction).not.toHaveBeenCalled();
      if (status === Status.MATCHED)
        expect(s.requestRepository.update).not.toHaveBeenCalled();
    },
  );

  it('rejects corrupt stored proof and repairs it from valid live evidence', async () => {
    const s = await setup();
    s.row.reconciliationStatus = Status.MATCHED;
    s.row.reconciliationProof = { ...s.proof, eventXdr: 'broken' };
    await s.service.run();
    expect(s.client.getTransaction).toHaveBeenCalledTimes(1);
    expect(s.row.reconciliationProof).toMatchObject({
      eventXdr: s.proof.eventXdr,
    });
  });

  it.each(['transaction', 'network', 'stale'])(
    'keeps %s RPC errors pending rather than MISMATCH or false receipt',
    async (source) => {
      const s = await setup();
      if (source === 'transaction')
        s.client.getTransaction.mockRejectedValue(
          new Error('secret RPC detail'),
        );
      if (source === 'network')
        s.client.getNetwork.mockRejectedValue(new Error('timeout'));
      if (source === 'stale')
        s.client.getLatestLedger.mockResolvedValue({
          sequence: 201,
          closeTime: '1',
        });
      const report = await s.service.run();
      expect(s.row.reconciliationStatus).toBe(Status.PENDING);
      expect(report.counts.pending).toBe(1);
      expect(report.totals.received).toBe('0');
      expect(report.totals.unverifiedSettledAmount).toBe('110000');
      expect(report.coverage.complete).toBe(false);
      expect(JSON.stringify(report)).not.toContain('secret RPC detail');
    },
  );

  it('classifies NOT_FOUND without implying the settlement was unpaid', async () => {
    const s = await setup();
    s.client.getTransaction.mockResolvedValue({
      txHash: s.row.txHash,
      status: rpc.Api.GetTransactionStatus.NOT_FOUND,
    });
    const report = await s.service.run();
    expect(s.row.reconciliationStatus).toBe(Status.NOT_FOUND);
    expect(s.row.status).toBe(RequestStatus.SETTLED);
    expect(report.totals.unverifiedSettledAmount).toBe('110000');
    expect(report.coverage.complete).toBe(false);
  });

  it.each(['payer', 'amount', 'failed'])(
    'marks confirmed contradictory %s evidence as MISMATCH',
    async (kind) => {
      const s = await setup();
      if (kind === 'payer') s.row.payer = otherKey.publicKey();
      if (kind === 'amount') {
        s.row.totalAmount = '110001';
        s.row.feeAmount = '10001';
      }
      if (kind === 'failed')
        s.client.getTransaction.mockResolvedValue({
          ...s.fixture.transaction,
          status: rpc.Api.GetTransactionStatus.FAILED,
        });
      const report = await s.service.run();
      expect(s.row.reconciliationStatus).toBe(Status.MISMATCH);
      expect(report.totals.received).toBe('0');
    },
  );

  it.each([
    { feeAmount: '9999' },
    { totalAmount: '1.1' },
    { providerAmount: '-1' },
    {
      providerAmount: '9007199254740993',
      feeAmount: '1',
      totalAmount: '9007199254740993',
    },
  ])('requires exact integer fee split: %j', async (change) => {
    const s = await setup();
    Object.assign(s.row, change);
    const report = await s.service.run();
    expect(report.issues).toContainEqual({
      kind: 'request',
      id: 'request-1',
      reason: 'invalid_fee_split',
    });
    expect(s.client.getTransaction).not.toHaveBeenCalled();
  });

  it('never credits the same transaction to multiple rows, even with cached proofs', async () => {
    const s = await setup();
    s.row.reconciliationProof = s.proof;
    s.row.reconciliationStatus = Status.MATCHED;
    s.rows.push(
      new ServiceRequestEntity({ ...s.row, id: id(4), requestId: 'duplicate' }),
    );
    const report = await s.service.run();
    expect(report.counts.mismatch).toBe(2);
    expect(report.totals.received).toBe('0');
    expect(s.client.getTransaction).not.toHaveBeenCalled();
  });

  it('backfills legacy auth from recorded SUCCESS with explicit provenance, preserving inferred snapshots and result ownership', async () => {
    const s = await setup();
    Object.assign(s.row, {
      network: null,
      payTo: null,
      authNonce: null,
      authExpirationLedger: null,
      signedAuthDigest: null,
      paymentHash: null,
      snapshotSource: RequestSnapshotSource.LEGACY_INFERRED,
      resultTokenHash: null,
    });
    const report = await s.service.run();
    expect(report.counts.legacyAuthBackfilled).toBe(1);
    expect(s.row.reconciliationStatus).toBe(Status.MATCHED);
    expect(s.row.paymentHash).toBe(s.auth.paymentHash);
    expect(s.row.reconciliationProof).toMatchObject({
      provenance: {
        authSource: 'recorded_transaction',
        snapshotSource: 'legacy_inferred',
      },
    });
    const patch = s.requestRepository.update.mock.calls[0][1];
    for (const key of [
      'providerUserId',
      'payoutWallet',
      'snapshotSource',
      'resultTokenHash',
      'startLedger',
    ])
      expect(patch).not.toHaveProperty(key);
    expect(s.row.resultTokenHash).toBeNull();
  });

  it.each(['payer', 'nonce', 'treasury', 'duplicate_identity', 'snapshot'])(
    'refuses legacy backfill with %s conflict',
    async (kind) => {
      const s = await setup();
      Object.assign(s.row, {
        signedAuthDigest: null,
        paymentHash: null,
        snapshotSource: RequestSnapshotSource.LEGACY_INFERRED,
      });
      if (kind === 'payer') s.row.payer = otherKey.publicKey();
      if (kind === 'nonce') s.row.authNonce = '999';
      if (kind === 'treasury') {
        const f = await paymentFixture({ payTo: otherKey.publicKey() });
        s.row.txHash = f.transaction.txHash;
        s.row.payTo = null;
        s.client.getTransaction.mockResolvedValue(f.transaction);
      }
      if (kind === 'snapshot')
        s.row.snapshotSource = RequestSnapshotSource.CAPTURED;
      if (kind === 'duplicate_identity')
        s.rows.push(
          new ServiceRequestEntity({
            ...s.row,
            id: id(4),
            paymentHash: s.auth.paymentHash,
            status: RequestStatus.SETTLE_UNKNOWN,
            txHash: null,
          }),
        );
      const report = await s.service.run();
      expect(s.row.reconciliationStatus).toBe(Status.MISMATCH);
      expect(s.row.signedAuthDigest).toBeNull();
      expect(report.counts.legacyAuthBackfilled).toBe(0);
    },
  );

  it('reports uncertain/legacy failures separately and never assumes them zero or unpaid', async () => {
    const s = await setup();
    s.row.status = RequestStatus.SETTLE_UNKNOWN;
    s.rows.push(
      new ServiceRequestEntity({
        ...s.row,
        id: id(4),
        requestId: 'legacy-failed',
        status: RequestStatus.SETTLE_FAILED,
      }),
    );
    const report = await s.service.run();
    expect(report.counts.uncertainSettlements).toBe(2);
    expect(report.totals.uncertainSettlementAmount).toBe('220000');
    expect(report.coverage.complete).toBe(false);
    expect(s.requestRepository.update).not.toHaveBeenCalled();
  });

  it('leaves unknown balance unknown, rather than reporting zero/shortfall', async () => {
    const s = await setup();
    s.balance.mockRejectedValue(new Error('timeout'));
    const report = await s.service.run();
    expect(report.totals.treasuryBalance).toBeUndefined();
    expect(report.totals.shortfall).toBeUndefined();
    expect(report.coverage.complete).toBe(false);
  });

  it('reports actual provider liability shortfall', async () => {
    const s = await setup();
    s.balance.mockResolvedValue({ amount: '1', ledger: 201 });
    const report = await s.service.run();
    expect(report.totals.shortfall).toBe('99999');
    expect(report.issues).toContainEqual({
      kind: 'treasury',
      reason: 'provider_liability_shortfall',
    });
  });

  it('does not report a false shortfall when a submitted payout debits the treasury before confirmation', async () => {
    const s = await setup();
    const { batch, payout } = await withPayout(s);
    batch.status = PayoutBatchStatus.SUBMITTED;
    payout.status = PayoutStatus.PENDING;
    s.balance.mockResolvedValue({ amount: '10000', ledger: 201 });
    const report = await s.service.run();
    expect(report.totals).toMatchObject({
      paid: '0',
      unpaidLiabilities: '100000',
      reservedLiabilities: '100000',
      indeterminateShortfall: '90000',
      shortfall: '0',
    });
    expect(report.issues).toContainEqual({
      kind: 'treasury',
      reason: 'payout_balance_indeterminate',
    });
    expect(report.issues).not.toContainEqual({
      kind: 'treasury',
      reason: 'provider_liability_shortfall',
    });
    expect(batch.status).toBe(PayoutBatchStatus.SUBMITTED);
    expect(s.row.payoutId).toBe(payout.id);
    expect(report.coverage.complete).toBe(false);
  });

  it('reconciles confirmed payout ops, persists durable proof, and removes liabilities only once confirmed and matched', async () => {
    const s = await setup();
    const { batch } = await withPayout(s);
    const report = await s.service.run();
    expect(batch.reconciliationStatus).toBe(Status.MATCHED);
    expect(batch.reconciliationProof).toMatchObject({
      txHash: batch.txHash,
      version: 1,
    });
    expect(report.totals).toMatchObject({
      paid: '100000',
      unpaidLiabilities: '0',
      received: '110000',
    });
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
    s.client.getTransaction
      .mockClear()
      .mockRejectedValue(new Error('outside retention'));
    expect((await s.service.run()).counts.matchedBatches).toBe(1);
    expect(s.client.getTransaction).not.toHaveBeenCalled();
  });

  it('does not turn an upstream receipt RPC outage into a payout mismatch', async () => {
    const s = await setup();
    const { batch } = await withPayout(s);
    s.row.reconciliationProof = null;
    s.client.getTransaction.mockRejectedValue(new Error('RPC outage'));
    const report = await s.service.run();
    expect(s.row.reconciliationStatus).toBe(Status.PENDING);
    expect(batch.reconciliationStatus).toBe(Status.PENDING);
    expect(report.issues).toContainEqual({
      kind: 'batch',
      id: batch.id,
      reason: 'payout_receipts_unverified',
    });
  });

  it('repairs corrupted payout evidence even when its old status was MATCHED', async () => {
    const s = await setup();
    const { batch, transaction } = await withPayout(s);
    batch.reconciliationStatus = Status.MATCHED;
    batch.reconciliationProof = {
      ...s.ledger.provePayout(transaction, batch.txHash!, [
        { destination: otherKey.publicKey(), amount: '100000' },
      ])!,
      resultXdr: 'invalid',
    };
    await s.service.run();
    expect(batch.reconciliationProof.resultXdr).toBe(
      transaction.resultXdr.toXdr('base64'),
    );
    expect(s.batchRepository.update).toHaveBeenCalledTimes(1);
  });

  it.each([PayoutBatchStatus.PENDING, PayoutBatchStatus.SUBMITTED])(
    'keeps reserved status %s unpaid until confirmation',
    async (status) => {
      const s = await setup();
      const { batch, payout } = await withPayout(s);
      batch.status = status;
      payout.status = PayoutStatus.PENDING;
      expect((await s.service.run()).totals).toMatchObject({
        paid: '0',
        unpaidLiabilities: '100000',
        reservedLiabilities: '100000',
      });
      expect(s.client.getTransaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    'amount',
    'destination',
    'source',
    'asset',
    'operation',
    'assignment',
    'duplicate_op',
  ])(
    'rejects payout %s mismatch and retains unpaid liabilities',
    async (kind) => {
      const s = await setup();
      const { batch, payout, transaction } = await withPayout(s);
      if (kind === 'assignment') payout.requestCount = 2;
      else if (kind === 'duplicate_op') {
        s.payouts.push(
          Object.assign(new PayoutEntity(), { ...payout, id: id(12) }),
        );
        batch.opCount = 2;
        batch.totalAmount = '200000';
      } else {
        const builder = new TransactionBuilder(
          new Account(
            kind === 'source' ? otherKey.publicKey() : treasuryKey.publicKey(),
            '10',
          ),
          { fee: '100', networkPassphrase: Networks.TESTNET },
        );
        builder.addOperation(
          kind === 'operation'
            ? Operation.manageData({ name: 'wrong', value: 'x' })
            : Operation.payment({
                destination:
                  kind === 'destination'
                    ? treasuryKey.publicKey()
                    : otherKey.publicKey(),
                asset: kind === 'asset' ? Asset.native() : asset,
                amount: kind === 'amount' ? '0.02' : '0.01',
              }),
        );
        const tx = builder.setTimeout(300).build();
        batch.txHash = Buffer.from(tx.hash()).toString('hex');
        batch.envelopeXdr = tx.toXDR();
        s.client.getTransaction.mockResolvedValue({
          ...transaction,
          txHash: batch.txHash,
          envelopeXdr: tx.toEnvelope(),
        });
      }
      const report = await s.service.run();
      expect(batch.reconciliationStatus).toBe(Status.MISMATCH);
      expect(report.totals.paid).toBe('0');
      expect(report.totals.unpaidLiabilities).toBe('100000');
    },
  );

  it.each(['timeout', 'not_found', 'failed'])(
    'classifies payout %s without releasing assignments or mutating settlement',
    async (kind) => {
      const s = await setup();
      const { batch, transaction } = await withPayout(s);
      if (kind === 'timeout')
        s.client.getTransaction.mockRejectedValue(new Error('timeout'));
      else
        s.client.getTransaction.mockResolvedValue({
          ...transaction,
          status:
            kind === 'not_found'
              ? rpc.Api.GetTransactionStatus.NOT_FOUND
              : rpc.Api.GetTransactionStatus.FAILED,
        });
      const report = await s.service.run();
      expect(batch.reconciliationStatus).toBe(
        kind === 'timeout'
          ? Status.PENDING
          : kind === 'not_found'
            ? Status.NOT_FOUND
            : Status.MISMATCH,
      );
      expect(batch.status).toBe(PayoutBatchStatus.CONFIRMED);
      expect(s.row.payoutId).toBe(id(10));
      expect(report.totals.unverifiedPayoutAmount).toBe('100000');
    },
  );

  it('validates exact payout multiset, not a set that collapses duplicate destinations/amounts', async () => {
    const s = await setup();
    const { transaction, batch } = await withPayout(s);
    const ops = [{ destination: otherKey.publicKey(), amount: '100000' }];
    expect(
      s.ledger.provePayout(transaction, batch.txHash!, ops),
    ).not.toBeNull();
    expect(
      s.ledger.provePayout(transaction, batch.txHash!, [...ops, ...ops]),
    ).toBeNull();
    const invalid = {
      ...transaction,
      resultXdr: new xdr.TransactionResult({
        feeCharged: xdr.Int64(100n),
        result: xdr.TransactionResultResult.txFailed([]),
        ext: xdr.TransactionResultExt.v0(),
      }),
    };
    expect(s.ledger.provePayout(invalid, batch.txHash!, ops)).toBeNull();
  });

  it('rolls back the entire snapshot on DB races/errors and always releases the lock/connection without leaking errors', async () => {
    const s = await setup();
    s.requestRepository.update.mockRejectedValue(
      new Error('secret SQL signed envelope'),
    );
    await expect(s.service.run()).rejects.toThrow(
      'Reconciliation failed; completion not confirmed',
    );
    expect(s.runner.rollbackTransaction).toHaveBeenCalled();
    expect(s.runner.commitTransaction).not.toHaveBeenCalled();
    expect(s.runner.query).toHaveBeenLastCalledWith(
      'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
      [TREASURY_ADVISORY_LOCK],
    );
    expect(s.runner.release).toHaveBeenCalled();
  });

  it('paginates database reads and does not load provider results or capability hashes', async () => {
    const s = await setup();
    s.row.status = RequestStatus.PROVIDER_FAILED;
    for (let n = 2; n <= 101; n++)
      s.rows.push(
        new ServiceRequestEntity({
          ...s.row,
          id: id(n),
          requestId: `request-${n}`,
        }),
      );
    expect((await s.service.run()).counts.requests).toBe(101);
    expect(s.requestRepository.createQueryBuilder).toHaveBeenCalledTimes(2);
    expect(s.requestRepository.queries[0].take).toHaveBeenCalledWith(100);
    expect(s.requestRepository.queries[1].where).toHaveBeenCalledWith(
      'row.id > :afterId',
      { afterId: id(100) },
    );
    expect(s.requestRepository.queries[0].addSelect).toHaveBeenCalledWith([
      'row.signedAuthDigest',
      'row.reconciliationProof',
    ]);
  });
});
