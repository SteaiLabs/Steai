import { ConfigService } from '@nestjs/config';
import {
  Account,
  Networks,
  rpc,
  type Transaction,
  xdr,
} from '@stellar/stellar-sdk';
import { FindOperator } from 'typeorm';

import {
  RequestSnapshotSource,
  ServiceRequestEntity,
  ServiceRequestStatus,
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
import type { PayoutConfig } from './config/payout.config';
import {
  PayoutBatchStatus as BatchStatus,
  PayoutBatchEntity,
  PayoutTrigger,
  ReconciliationStatus,
} from './entities/payout-batch.entity';
import { PayoutEntity, PayoutStatus } from './entities/payout.entity';
import { PayoutService } from './payout.service';
import { TREASURY_ADVISORY_LOCK } from './reconciliation.service';

const NOW = new Date('2026-11-03T09:30:00Z');
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as Uuid;

function memoryDatabase() {
  const rows: ServiceRequestEntity[] = [],
    batches: PayoutBatchEntity[] = [],
    payouts: PayoutEntity[] = [];
  const events: string[] = [];
  const tables = new Map<unknown, any[]>([
    [ServiceRequestEntity, rows],
    [PayoutBatchEntity, batches],
    [PayoutEntity, payouts],
  ]);
  let serial = 10000,
    lockHeld = false;
  const match = (row: any, where: any) =>
    Object.entries(where).every(([key, value]) => {
      if (value instanceof FindOperator) {
        if (value.type === 'in') return value.value.includes(row[key]);
        if (value.type === 'isNull') return row[key] == null;
      }
      return row[key] === value;
    });
  const repositories = new Map(
    [...tables.entries()].map(([entity, table]) => [
      entity,
      {
        create: jest.fn((value) => ({ ...value })),
        save: jest.fn(async (value) => {
          const saved = {
            id: id(++serial),
            createdAt: NOW,
            reconciliationStatus: ReconciliationStatus.PENDING,
            ...value,
          };
          table.push(structuredClone(saved));
          events.push(
            entity === PayoutBatchEntity ? 'save-batch' : 'save-payout',
          );
          return saved;
        }),
        update: jest.fn(async (where, patch) => {
          let affected = 0;
          for (const row of table)
            if (match(row, where)) {
              Object.assign(row, structuredClone(patch));
              affected++;
            }
          events.push(
            `update-${entity === ServiceRequestEntity ? 'request' : entity === PayoutBatchEntity ? 'batch' : 'payout'}`,
          );
          return { affected };
        }),
        createQueryBuilder: jest.fn(() => {
          const predicates: ((row: any) => boolean)[] = [];
          let limit = Infinity;
          const filter = (sql: string, params: any) => {
            if (params?.active)
              predicates.push((row) => params.active.includes(row.status));
            if (params?.status !== undefined)
              predicates.push(
                (row) =>
                  row.status === params.status &&
                  row.reconciliationStatus === params.matched &&
                  row.payoutId == null,
              );
            if (params?.afterId)
              predicates.push((row) => row.id > params.afterId);
            if (params?.batchId)
              predicates.push((row) => row.batchId === params.batchId);
            if (params?.ids)
              predicates.push((row) =>
                params.ids.includes(
                  sql.includes('request.payoutId') ? row.payoutId : row.id,
                ),
              );
            return query;
          };
          const query = {
            addSelect: jest.fn().mockReturnThis(),
            orderBy: jest.fn().mockReturnThis(),
            setLock: jest.fn().mockReturnThis(),
            where: jest.fn(filter),
            andWhere: jest.fn(filter),
            take: jest.fn((n) => {
              limit = n;
              return query;
            }),
            getMany: jest.fn(async () =>
              structuredClone(
                table
                  .filter((row) =>
                    predicates.every((predicate) => predicate(row)),
                  )
                  .sort((a, b) => a.id.localeCompare(b.id))
                  .slice(0, limit),
              ),
            ),
          };
          return query;
        }),
      },
    ]),
  );
  const runners: any[] = [];
  const dataSource = {
    createQueryRunner: jest.fn(() => {
      let snapshot: any[][] | undefined;
      let owned = false;
      const runner = {
        isTransactionActive: false,
        connect: jest.fn(),
        release: jest.fn().mockResolvedValue(undefined),
        manager: { getRepository: (entity) => repositories.get(entity) },
        query: jest.fn(async (sql, values) => {
          expect(values).toEqual([TREASURY_ADVISORY_LOCK]);
          if (sql.includes('pg_try_advisory_lock')) {
            events.push('lock');
            if (lockHeld) return [{ locked: false }];
            lockHeld = owned = true;
            return [{ locked: true }];
          }
          if (sql.includes('pg_advisory_unlock') && owned) {
            lockHeld = owned = false;
            events.push('unlock');
          }
          return [];
        }),
        startTransaction: jest.fn(async () => {
          snapshot = [...tables.values()].map((table) =>
            structuredClone(table),
          );
          runner.isTransactionActive = true;
          events.push('begin');
        }),
        commitTransaction: jest.fn(async () => {
          snapshot = undefined;
          runner.isTransactionActive = false;
          events.push('commit');
        }),
        rollbackTransaction: jest.fn(async () => {
          if (snapshot)
            [...tables.values()].forEach((table, i) =>
              table.splice(0, table.length, ...snapshot![i]),
            );
          snapshot = undefined;
          runner.isTransactionActive = false;
          events.push('rollback');
        }),
      };
      runners.push(runner);
      return runner;
    }),
  };
  return {
    dataSource,
    runners,
    rows,
    batches,
    payouts,
    repositories,
    events,
    setBusy: () => {
      lockHeld = true;
    },
  };
}

async function setup(overrides: Partial<PayoutConfig> = {}) {
  const db = memoryDatabase();
  const payout: PayoutConfig = {
    enabled: true,
    intervalMs: 300000,
    thresholdAmount: '500000',
    minAmount: '1',
    maxOpsPerTx: 100,
    reconcileIntervalMs: 600000,
    settlementRecoveryIntervalMs: 60000,
    treasurySecretKey: treasuryKey.secret(),
    ...overrides,
  };
  const chain = {
    sequence: 201,
    closeTime: Math.floor(NOW.getTime() / 1000),
    oldestLedger: 1,
  };
  const included = new Map<string, { tx: Transaction; failed?: boolean }>();
  let sequence = 10;
  const client = {
    getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.TESTNET }),
    getLatestLedger: jest.fn(async () => ({
      sequence: chain.sequence,
      closeTime: String(chain.closeTime),
    })),
    getHealth: jest.fn(async () => ({
      status: 'healthy',
      latestLedger: chain.sequence,
      oldestLedger: chain.oldestLedger,
    })),
    getAccount: jest.fn(
      async () => new Account(treasuryKey.publicKey(), String(sequence++)),
    ),
    getTransaction: jest.fn(async (txHash: string) => {
      const entry = included.get(txHash);
      const common = {
        txHash,
        latestLedger: chain.sequence,
        oldestLedger: chain.oldestLedger,
        latestLedgerCloseTime: chain.closeTime,
        oldestLedgerCloseTime: chain.closeTime - 100,
      };
      if (!entry)
        return { ...common, status: rpc.Api.GetTransactionStatus.NOT_FOUND };
      return {
        ...common,
        status: entry.failed
          ? rpc.Api.GetTransactionStatus.FAILED
          : rpc.Api.GetTransactionStatus.SUCCESS,
        ledger: chain.sequence,
        createdAt: chain.closeTime,
        applicationOrder: 1,
        feeBump: false,
        envelopeXdr: entry.tx.toEnvelope(),
        resultMetaXdr: xdr.TransactionMeta.operations([]),
        resultXdr: new xdr.TransactionResult({
          feeCharged: xdr.Int64(100n),
          result: entry.failed
            ? xdr.TransactionResultResult.txFailed([])
            : xdr.TransactionResultResult.txSuccess([]),
          ext: xdr.TransactionResultExt.v0(),
        }),
      };
    }),
    sendTransaction: jest.fn(async (tx: Transaction) => {
      db.events.push('send');
      const hash = Buffer.from(tx.hash()).toString('hex');
      // Any RPC submission must already have a committed batch and all reservations.
      expect(db.events).toContain('commit');
      expect(db.runners.at(-1).isTransactionActive).toBe(false);
      const batch = db.batches.find((item) => item.txHash === hash)!;
      expect(batch.status).toBe(BatchStatus.SUBMITTED);
      expect(batch.envelopeXdr).toBe(tx.toXDR());
      expect(
        db.payouts.filter((item) => item.batchId === batch.id),
      ).toHaveLength(tx.operations.length);
      expect(
        db.rows.filter((row) =>
          db.payouts.some(
            (item) => item.batchId === batch.id && item.id === row.payoutId,
          ),
        ).length,
      ).toBeGreaterThan(0);
      included.set(hash, { tx });
      return { status: 'PENDING', hash };
    }),
  };
  const stellar = {
    rpc: client,
    networkPassphrase: Networks.TESTNET,
    usdcAsset: asset,
    usdcContractId: contractId,
  };
  const config = new ConfigService({
    payout,
    x402: { gatewayTreasuryAddress: treasuryKey.publicKey() },
  });
  const ledger = new UsdcLedgerService(stellar as never, config as never);
  const balance = jest
    .spyOn(ledger, 'getTreasuryBalance')
    .mockResolvedValue({ amount: '999999999', ledger: chain.sequence });
  const build = jest.spyOn(ledger, 'buildPayout');
  const accounts = {
    getAccountStatus: jest.fn().mockResolvedValue({
      exists: true,
      canReceiveUsdc: true,
      xlm: { balance: '100', minimumBalance: '1' },
    }),
  };
  const reconciliation = {
    run: jest.fn(async () => {
      db.events.push('reconcile');
      return {};
    }),
  };
  const service = new PayoutService(
    db.dataSource as never,
    reconciliation as never,
    ledger,
    stellar as never,
    accounts as never,
    config as never,
  );
  async function addReceipt(provider = id(500), wallet = otherKey.publicKey()) {
    const index = db.rows.length + 1;
    const fixture = await paymentFixture({ nonce: BigInt(index) });
    const auth = extractTransferAuth(fixture.tx, contractId, Networks.TESTNET);
    const row = new ServiceRequestEntity({
      id: id(index),
      requestId: `request-${index}`,
      serviceId: id(600),
      status: ServiceRequestStatus.SETTLED,
      providerUserId: provider,
      payoutWallet: wallet,
      snapshotSource: RequestSnapshotSource.CAPTURED,
      providerAmount: '100000',
      feeAmount: '10000',
      totalAmount: auth.amount,
      network: auth.network,
      payer: auth.payer,
      payTo: auth.payTo,
      authNonce: auth.nonce,
      authExpirationLedger: String(auth.expirationLedger),
      paymentHash: auth.paymentHash,
      signedAuthDigest: auth.signedAuthDigest,
      txHash: fixture.transaction.txHash,
      reconciliationStatus: ReconciliationStatus.MATCHED,
      reconciliationProof: ledger.proveTransfer(fixture.transaction, auth),
      payoutId: null,
      responseBody: { secret: 'private result' },
      resultTokenHash: 'private capability',
    });
    db.rows.push(row);
    return row;
  }
  await addReceipt();
  return {
    db,
    payout,
    chain,
    included,
    client,
    ledger,
    balance,
    build,
    accounts,
    reconciliation,
    service,
    addReceipt,
  };
}

async function prepared(
  s: Awaited<ReturnType<typeof setup>>,
  status = BatchStatus.PENDING,
) {
  const row = s.db.rows[0];
  const built = await s.ledger.buildPayout(
    [{ destination: row.payoutWallet!, amount: row.providerAmount }],
    id(800),
  );
  const batch = Object.assign(new PayoutBatchEntity(), {
    ...built,
    id: id(800),
    network: 'stellar:testnet',
    status,
    trigger: PayoutTrigger.MANUAL,
  });
  const payout = Object.assign(new PayoutEntity(), {
    id: id(801),
    batchId: batch.id,
    providerUserId: row.providerUserId,
    payoutWallet: row.payoutWallet,
    amount: row.providerAmount,
    requestCount: 1,
    status: PayoutStatus.PENDING,
  });
  s.db.batches.push(batch);
  s.db.payouts.push(payout);
  row.payoutId = payout.id;
  s.build.mockClear();
  // Existing committed fixtures predate this run.
  s.db.events.push('commit');
  return batch;
}

describe('PayoutService', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(NOW));
  afterEach(() => jest.useRealTimers());

  it('groups two providers by immutable provider+wallet and persists everything before submission', async () => {
    const s = await setup();
    await s.addReceipt();
    await s.addReceipt(id(501)); // Same wallet, different owner stays a separate payout.
    const summary = await s.service.run();
    expect(summary).toMatchObject({
      status: 'complete',
      prepared: 1,
      confirmed: 1,
      submissionAttempts: 1,
      paidAmount: '300000',
      pendingAmount: '0',
    });
    expect(s.db.payouts.map((item) => item.amount)).toEqual([
      '200000',
      '100000',
    ]);
    expect(
      s.db.payouts.every((item) => item.status === PayoutStatus.CONFIRMED),
    ).toBe(true);
    expect(s.db.rows.every((row) => row.payoutId)).toBe(true);
    expect(s.db.events.indexOf('reconcile')).toBeLessThan(
      s.db.events.indexOf('lock'),
    );
    expect(s.db.events.indexOf('commit')).toBeLessThan(
      s.db.events.indexOf('send'),
    );
    expect(JSON.stringify(summary)).not.toContain('private');
    expect(JSON.stringify(summary)).not.toContain(s.payout.treasurySecretKey!);
    expect(JSON.stringify(summary)).not.toContain(s.db.batches[0].envelopeXdr!);
    const repeat = await s.service.run();
    expect(repeat.confirmed).toBe(0);
    expect(s.client.sendTransaction).toHaveBeenCalledTimes(1);
    expect(s.db.rows[0].responseBody).toEqual({ secret: 'private result' });
  });

  it('splits 101 distinct payout groups into 100 + 1 operations and confirms first before building next', async () => {
    const s = await setup();
    for (let n = 1; n < 101; n++) await s.addReceipt(id(500 + n));
    const summary = await s.service.run();
    expect(summary).toMatchObject({
      confirmed: 2,
      prepared: 2,
      paidAmount: '10100000',
    });
    expect(s.build.mock.calls.map(([ops]) => ops.length)).toEqual([100, 1]);
    expect(s.db.batches.map((batch) => batch.status)).toEqual([
      BatchStatus.CONFIRMED,
      BatchStatus.CONFIRMED,
    ]);
    expect(s.client.getAccount).toHaveBeenCalledTimes(2);
  });

  it('stops chunking after one unresolved batch instead of consuming another treasury sequence', async () => {
    const s = await setup({ maxOpsPerTx: 1 });
    await s.addReceipt(id(501));
    s.client.sendTransaction.mockResolvedValue({
      status: 'DUPLICATE',
      hash: 'ignored',
    });
    expect(await s.service.run()).toMatchObject({
      status: 'pending',
      prepared: 1,
      submissionAttempts: 1,
    });
    expect(s.build).toHaveBeenCalledTimes(1);
    expect(s.db.rows.filter((row) => row.payoutId === null)).toHaveLength(1);
  });

  it('honors disable before reconciliation, keys, locks, or network calls', async () => {
    const s = await setup({ enabled: false });
    expect((await s.service.run()).status).toBe('disabled');
    expect(s.reconciliation.run).not.toHaveBeenCalled();
    expect(s.client.getNetwork).not.toHaveBeenCalled();
    expect(s.db.dataSource.createQueryRunner).not.toHaveBeenCalled();
  });

  it.each(['key', 'network'])(
    'fails closed on %s guard without leaking secrets',
    async (kind) => {
      const s = await setup();
      if (kind === 'key') s.payout.treasurySecretKey = 'not-a-secret';
      else
        s.client.getNetwork.mockResolvedValue({ passphrase: Networks.PUBLIC });
      const result = await s.service.run();
      expect(result.status).toBe('error');
      expect(JSON.stringify(result)).not.toContain('not-a-secret');
      expect(s.reconciliation.run).not.toHaveBeenCalled();
      expect(s.client.sendTransaction).not.toHaveBeenCalled();
    },
  );

  it('threshold uses integer pending amount, while schedule/manual do not require it', async () => {
    const s = await setup();
    expect(await s.service.run(PayoutTrigger.THRESHOLD)).toMatchObject({
      status: 'skipped',
      eligibleAmount: '100000',
      reasons: ['below_threshold'],
    });
    expect(s.build).not.toHaveBeenCalled();
    expect((await s.service.run(PayoutTrigger.SCHEDULE)).confirmed).toBe(1);
  });

  it('serializes concurrent runners with the shared treasury advisory lock', async () => {
    const s = await setup();
    const results = await Promise.all([s.service.run(), s.service.run()]);
    expect(results.map((result) => result.status).sort()).toEqual([
      'busy',
      'complete',
    ]);
    expect(s.client.sendTransaction).toHaveBeenCalledTimes(1);
    expect(
      s.db.runners.every((runner) => runner.release.mock.calls.length === 1),
    ).toBe(true);
  });

  it.each([
    ['missing_proof', { reconciliationProof: null }],
    ['fee_split', { feeAmount: '9' }],
    ['missing_snapshot', { providerUserId: null }],
    ['invalid_wallet', { payoutWallet: 'bad' }],
    ['treasury', { payoutWallet: treasuryKey.publicKey() }],
  ])('skips %s without reserving or losing its balance', async (_, patch) => {
    const s = await setup();
    Object.assign(s.db.rows[0], patch);
    const summary = await s.service.run();
    expect(summary.status).toBe('skipped');
    expect(Object.values(summary.skipped)[0]).toEqual({
      requests: 1,
      amount: '100000',
    });
    expect(s.db.rows[0].payoutId).toBeNull();
    expect(s.build).not.toHaveBeenCalled();
  });

  it.each(['minimum', 'unreceivable', 'account_rpc'])(
    'reports %s skips without reservations',
    async (kind) => {
      const s = await setup(kind === 'minimum' ? { minAmount: '100001' } : {});
      if (kind === 'unreceivable')
        s.accounts.getAccountStatus.mockResolvedValue({
          canReceiveUsdc: false,
        });
      if (kind === 'account_rpc')
        s.accounts.getAccountStatus.mockRejectedValue(
          new Error('secret rpc credentials'),
        );
      const summary = await s.service.run();
      expect(Object.values(summary.skipped)[0]).toMatchObject({
        requests: 1,
        amount: '100000',
      });
      expect(s.db.rows[0].payoutId).toBeNull();
      expect(s.client.sendTransaction).not.toHaveBeenCalled();
    },
  );

  it.each(['USDC', 'XLM'])(
    'does not prepare when fresh treasury %s is insufficient',
    async (kind) => {
      const s = await setup();
      if (kind === 'USDC')
        s.balance.mockResolvedValue({ amount: '99999', ledger: 201 });
      else
        s.accounts.getAccountStatus.mockResolvedValue({
          canReceiveUsdc: true,
          xlm: { balance: '1', minimumBalance: '1' },
        });
      const summary = await s.service.run();
      expect(summary.status).toBe('skipped');
      expect(summary.reasons).toContain(
        kind === 'USDC'
          ? 'insufficient_treasury_usdc'
          : 'insufficient_xlm_for_fees',
      );
      expect(s.db.batches).toHaveLength(0);
      expect(s.build).not.toHaveBeenCalled();
    },
  );

  it('rechecks locked receipt state before reserving a built envelope', async () => {
    const s = await setup();
    const build = s.build.getMockImplementation()!;
    s.build.mockImplementationOnce(async (...args) => {
      const result = await build.apply(s.ledger, args);
      s.db.rows[0].reconciliationStatus = ReconciliationStatus.MISMATCH;
      return result;
    });
    const result = await s.service.run();
    expect(result.status).toBe('error');
    expect(s.db.batches).toHaveLength(0);
    expect(s.db.rows[0].payoutId).toBeNull();
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
  });

  it('never sends after a lost preparation commit acknowledgement, even if persistence actually committed', async () => {
    const s = await setup();
    const makeRunner =
      s.db.dataSource.createQueryRunner.getMockImplementation()!;
    s.db.dataSource.createQueryRunner.mockImplementationOnce(() => {
      const runner = makeRunner();
      const commit = runner.commitTransaction.getMockImplementation()!;
      runner.commitTransaction.mockImplementationOnce(async () => {
        await commit();
        throw new Error('lost commit ack');
      });
      return runner;
    });
    expect(await s.service.run()).toMatchObject({
      status: 'error',
      reasons: ['preparation_persistence_unknown'],
    });
    expect(s.db.batches).toHaveLength(1);
    expect(s.db.rows[0].payoutId).not.toBeNull();
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
    const xdr = s.db.batches[0].envelopeXdr;
    expect((await s.service.run()).confirmed).toBe(1);
    expect(s.build).toHaveBeenCalledTimes(1);
    expect(s.db.batches[0].envelopeXdr).toBe(xdr);
  });

  it('resumes PENDING prepared after interruption before submit using identical XDR', async () => {
    const s = await setup();
    const batch = await prepared(s);
    const before = batch.envelopeXdr;
    expect(await s.service.run()).toMatchObject({
      resumed: 1,
      prepared: 0,
      confirmed: 1,
    });
    expect(s.build).not.toHaveBeenCalled();
    expect(s.client.sendTransaction.mock.calls[0][0].toXDR()).toBe(before);
  });

  it('recovers after submission/finalization DB failure by observing first, without another send', async () => {
    const s = await setup();
    const batches = s.db.repositories.get(PayoutBatchEntity)!;
    const update = batches.update.getMockImplementation()!;
    batches.update.mockImplementation(async (where, patch) => {
      if (patch.status === BatchStatus.CONFIRMED)
        throw new Error('database interruption');
      return update(where, patch);
    });
    expect((await s.service.run()).status).toBe('error');
    expect(s.db.batches[0].status).toBe(BatchStatus.SUBMITTED);
    expect(s.db.rows[0].payoutId).not.toBeNull();
    batches.update.mockImplementation(update);
    expect((await s.service.run()).confirmed).toBe(1);
    expect(s.client.sendTransaction).toHaveBeenCalledTimes(1);
    expect(s.build).toHaveBeenCalledTimes(1);
  });

  it.each(['ERROR', 'DUPLICATE', 'timeout', 'TRY_AGAIN_LATER'])(
    'keeps %s ambiguous, reserves once and only retries the same envelope',
    async (outcome) => {
      const s = await setup();
      if (outcome === 'timeout')
        s.client.sendTransaction.mockRejectedValue(new Error('secret timeout'));
      else
        s.client.sendTransaction.mockResolvedValue({
          status: outcome,
          hash: 'ignored',
        });
      expect((await s.service.run()).status).toBe('pending');
      const original = s.db.batches[0].envelopeXdr;
      expect(s.db.batches[0].status).toBe(BatchStatus.SUBMITTED);
      expect(s.db.rows[0].payoutId).not.toBeNull();
      expect((await s.service.run()).status).toBe('pending');
      expect(s.build).toHaveBeenCalledTimes(1);
      expect(
        s.client.sendTransaction.mock.calls.map(([tx]) => tx.toXDR()),
      ).toEqual([original, original]);
      expect(s.db.payouts).toHaveLength(1);
    },
  );

  it('reports XLM rejection explicitly but does not release on RPC ERROR', async () => {
    const s = await setup();
    s.client.sendTransaction.mockResolvedValue({
      status: 'ERROR',
      hash: 'ignored',
      errorResult: new xdr.TransactionResult({
        feeCharged: xdr.Int64(0n),
        result: xdr.TransactionResultResult.txInsufficientBalance(),
        ext: xdr.TransactionResultExt.v0(),
      }),
    } as never);
    const summary = await s.service.run();
    expect(summary.reasons).toContain('submission_insufficient_xlm');
    expect(summary.status).toBe('pending');
    expect(s.db.rows[0].payoutId).not.toBeNull();
  });

  it('treats positive chain proof as authoritative even when send throws', async () => {
    const s = await setup();
    const send = s.client.sendTransaction.getMockImplementation()!;
    s.client.sendTransaction.mockImplementationOnce(async (tx) => {
      await send(tx);
      throw new Error('lost acknowledgement');
    });
    expect((await s.service.run()).confirmed).toBe(1);
  });

  it('retains reservations on an invalid confirmed proof and never builds another batch', async () => {
    const s = await setup();
    await prepared(s);
    const observe = jest.spyOn(s.ledger, 'observePayout').mockResolvedValue({
      outcome: 'confirmed',
      proof: { txHash: 'wrong' },
    } as never);
    const summary = await s.service.run();
    expect(summary.status).toBe('pending');
    expect(summary.reasons).toContain('payout_proof_mismatch');
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
    expect(s.build).not.toHaveBeenCalled();
    expect(s.db.rows[0].payoutId).not.toBeNull();
    observe.mockRestore();
  });

  it.each(['maxTime', 'envelope', 'amount', 'signature'])(
    'rejects corrupted prepared %s before observing/submitting/releasing',
    async (kind) => {
      const s = await setup();
      const batch = await prepared(s);
      if (kind === 'maxTime') batch.maxTime = '1';
      if (kind === 'envelope') batch.envelopeXdr = 'invalid';
      if (kind === 'amount') s.db.payouts[0].amount = '1';
      if (kind === 'signature') {
        const { TransactionBuilder } = await import('@stellar/stellar-sdk');
        const tx = TransactionBuilder.fromXDR(
          batch.envelopeXdr!,
          Networks.TESTNET,
        );
        tx.signatures.splice(0);
        batch.envelopeXdr = tx.toXDR();
      }
      expect(await s.service.run()).toMatchObject({
        status: 'pending',
        reasons: ['prepared_batch_mismatch'],
      });
      expect(s.client.getTransaction).not.toHaveBeenCalled();
      expect(s.client.sendTransaction).not.toHaveBeenCalled();
      expect(s.db.rows[0].payoutId).not.toBeNull();
    },
  );

  it('atomically releases once for conclusive onchain failure, never on mere submission error', async () => {
    const s = await setup();
    s.client.sendTransaction.mockImplementationOnce(async (tx) => {
      s.included.set(Buffer.from(tx.hash()).toString('hex'), {
        tx,
        failed: true,
      });
      return { status: 'PENDING', hash: '' };
    });
    const summary = await s.service.run();
    expect(summary).toMatchObject({
      failed: 1,
      confirmed: 0,
      pendingAmount: '0',
    });
    expect(s.db.batches[0].status).toBe(BatchStatus.FAILED);
    expect(s.db.payouts[0].status).toBe(PayoutStatus.FAILED);
    expect(s.db.rows[0].payoutId).toBeNull();
    expect(s.db.batches[0].reconciliationProof).toHaveProperty('resultXdr');
    s.db.rows[0].reconciliationStatus = ReconciliationStatus.MISMATCH;
    expect((await s.service.run()).failed).toBe(0);
    expect(s.db.batches).toHaveLength(1);
  });

  it('requires complete retained coverage and observed ledger close after signed maxTime to release', async () => {
    const s = await setup();
    const batch = await prepared(s);
    jest.setSystemTime(new Date(NOW.getTime() + 301000));
    s.chain.closeTime += 301;
    s.chain.sequence++;
    expect((await s.service.run()).failed).toBe(1);
    expect(s.db.rows[0].payoutId).toBeNull();
    expect(s.db.batches[0].reconciliationProof).toMatchObject({
      kind: 'payout_absence',
      txHash: batch.txHash,
      maxTime: batch.maxTime,
      coverage: { complete: true },
    });
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
  });

  it.each(['local_clock_only', 'retention_gap', 'rpc_down'])(
    'keeps %s uncertain and reserved even after apparent expiration',
    async (kind) => {
      const s = await setup();
      await prepared(s);
      jest.setSystemTime(new Date(NOW.getTime() + 301000));
      if (kind === 'retention_gap') {
        s.chain.closeTime += 301;
        s.chain.sequence++;
        s.chain.oldestLedger = 202;
      }
      if (kind === 'rpc_down')
        s.client.getTransaction.mockRejectedValue(new Error('unavailable'));
      expect((await s.service.run()).status).toBe('pending');
      expect(s.db.rows[0].payoutId).not.toBeNull();
      expect(s.db.batches[0].status).toBe(BatchStatus.PENDING);
      expect(s.client.sendTransaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    { complete: false },
    { startLedger: 200 },
    { oldestLedger: 202 },
    { latestLedger: undefined },
    { scannedThroughLedger: 200 },
    { latestLedgerCloseTime: '1' },
  ])('refuses incomplete or unbound absence proof: %j', async (change) => {
    const s = await setup();
    await prepared(s);
    jest.setSystemTime(new Date(NOW.getTime() + 301000));
    s.chain.closeTime += 301;
    s.chain.sequence++;
    jest.spyOn(s.ledger, 'observePayout').mockResolvedValue({
      outcome: 'absent',
      coverage: {
        complete: true,
        startLedger: 201,
        targetLedger: 202,
        scannedThroughLedger: 202,
        oldestLedger: 1,
        latestLedger: 202,
        latestLedgerCloseTime: String(s.chain.closeTime),
        pages: 0,
        ...change,
      },
    });
    expect((await s.service.run()).status).toBe('pending');
    expect(s.db.rows[0].payoutId).not.toBeNull();
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
  });

  it('rolls back a failed payout release if any request reservation CAS fails', async () => {
    const s = await setup();
    s.client.sendTransaction.mockImplementationOnce(async (tx) => {
      s.included.set(Buffer.from(tx.hash()).toString('hex'), {
        tx,
        failed: true,
      });
      return { status: 'PENDING', hash: '' };
    });
    const requests = s.db.repositories.get(ServiceRequestEntity)!;
    const update = requests.update.getMockImplementation()!;
    requests.update.mockImplementation(async (where, patch) =>
      patch.payoutId === null ? { affected: 0 } : update(where, patch),
    );
    expect((await s.service.run()).status).toBe('error');
    expect(s.db.batches[0].status).toBe(BatchStatus.SUBMITTED);
    expect(s.db.payouts[0].status).toBe(PayoutStatus.PENDING);
    expect(s.db.rows[0].payoutId).not.toBeNull();
  });

  it('blocks new work if historical data contains multiple unresolved batches', async () => {
    const s = await setup();
    const batch = await prepared(s);
    s.db.batches.push(
      Object.assign(new PayoutBatchEntity(), { ...batch, id: id(900) }),
    );
    expect(await s.service.run()).toMatchObject({
      status: 'error',
      reasons: ['multiple_unresolved_batches'],
    });
    expect(s.client.sendTransaction).not.toHaveBeenCalled();
    expect(s.build).not.toHaveBeenCalled();
  });

  it('rolls back batch/payout/reservation release together when conditional finalization loses a race', async () => {
    const s = await setup();
    const payouts = s.db.repositories.get(PayoutEntity)!;
    payouts.update.mockResolvedValue({ affected: 0 });
    const summary = await s.service.run();
    expect(summary.status).toBe('error');
    expect(s.db.batches[0].status).toBe(BatchStatus.SUBMITTED);
    expect(s.db.payouts[0].status).toBe(PayoutStatus.PENDING);
    expect(s.db.rows[0].payoutId).not.toBeNull();
    expect(s.db.events).toContain('rollback');
  });
});
