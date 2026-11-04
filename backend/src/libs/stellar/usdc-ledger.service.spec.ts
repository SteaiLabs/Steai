import { ConfigService } from '@nestjs/config';
import {
  Account,
  Asset,
  Networks,
  rpc,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import type { AllConfigType } from '@/config/config.type';
import {
  asset,
  contractId,
  eventCursor,
  otherKey,
  paymentFixture,
  treasuryKey,
} from './__fixtures__/payment';
import { extractTransferAuth } from './payment-auth';
import { UsdcLedgerService } from './usdc-ledger.service';

function setup(enabled = false) {
  const now = Math.floor(Date.now() / 1000);
  const client = {
    getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.TESTNET }),
    getHealth: jest.fn().mockResolvedValue({
      status: 'healthy',
      oldestLedger: 1,
      latestLedger: 201,
    }),
    getEvents: jest.fn(),
    getTransaction: jest.fn(),
    getLedgerEntries: jest.fn(),
    sendTransaction: jest.fn(),
    getAccount: jest
      .fn()
      .mockResolvedValue(new Account(treasuryKey.publicKey(), '1')),
    getLatestLedger: jest
      .fn()
      .mockResolvedValue({ sequence: 201, closeTime: String(now) }),
  };
  const config = {
    enabled,
    maxOpsPerTx: 100,
    treasurySecretKey: treasuryKey.secret(),
  };
  const stellar = {
    rpc: client,
    networkPassphrase: Networks.TESTNET,
    usdcAsset: asset,
    usdcContractId: contractId,
  };
  const service = new UsdcLedgerService(
    stellar as never,
    {
      getOrThrow: () => config,
      get: () => treasuryKey.publicKey(),
    } as unknown as ConfigService<AllConfigType>,
  );
  return { service, client, now, stellar };
}
function page(
  cursor = eventCursor(200, true),
  events: rpc.Api.EventResponse[] = [],
  overrides = {},
): rpc.Api.GetEventsResponse {
  return {
    events,
    cursor,
    latestLedger: 201,
    oldestLedger: 1,
    latestLedgerCloseTime: String(Math.floor(Date.now() / 1000)),
    oldestLedgerCloseTime: '1',
    ...overrides,
  };
}
async function fixture() {
  const item = await paymentFixture();
  return {
    ...item,
    auth: extractTransferAuth(item.tx, contractId, Networks.TESTNET),
  };
}

describe('USDC transfer evidence', () => {
  it('matches parsed RPC event and full signed auth; retains reusable proof', async () => {
    const { service, client } = setup();
    const f = await fixture();
    client.getEvents.mockResolvedValue(
      page(eventCursor(200, true), [f.rpcEvent]),
    );
    client.getTransaction.mockResolvedValue(f.transaction);
    const result = await service.findTransfer(f.auth, 100);
    expect(result.outcome).toBe('matched');
    if (result.outcome !== 'matched') throw new Error('Expected proof');
    expect(result.proof).toMatchObject({
      version: 1,
      txHash: f.transaction.txHash,
      ledger: 150,
    });
    client.getTransaction.mockRejectedValue(new Error('outside retention'));
    expect(
      service.matchesStoredTransferProof(
        JSON.parse(JSON.stringify(result.proof)),
        f.auth,
      ),
    ).toBe(true);
    expect(
      service.matchesStoredTransferProof(
        { ...result.proof, txHash: '0'.repeat(64) },
        f.auth,
      ),
    ).toBe(false);
    expect(
      service.proveTransfer(
        { ...f.transaction, status: rpc.Api.GetTransactionStatus.FAILED },
        f.auth,
      ),
    ).toBeNull();
  });

  it('requires credentials, invocation, event, amount, and exact signed digest', async () => {
    const { service } = setup();
    const f = await fixture();
    for (const change of [
      { nonce: '124' },
      { amount: '1' },
      { payTo: otherKey.publicKey() },
      { signedAuthDigest: '0'.repeat(64) },
      { network: 'stellar:pubnet' },
    ])
      expect(
        service.proveTransfer(f.transaction, {
          ...f.auth,
          ...change,
        } as typeof f.auth),
      ).toBeNull();
    expect(
      service.proveTransfer(
        {
          ...f.transaction,
          events: { transactionEventsXdr: [], contractEventsXdr: [] },
          resultMetaXdr: xdr.TransactionMeta.operations([]),
        },
        f.auth,
      ),
    ).toBeNull();
    expect(service.proveTransfer(f.transaction, f.auth, 1)).toBeNull();
    const wrongInvocation = await paymentFixture({ operationAmount: 1n });
    expect(
      service.proveTransfer(wrongInvocation.transaction, f.auth),
    ).toBeNull();
  });

  it('continues through EMPTY partial scan windows until expiration is covered', async () => {
    const { service, client } = setup();
    const { auth } = await fixture();
    client.getEvents
      .mockResolvedValueOnce(page(eventCursor(149, true)))
      .mockResolvedValueOnce(page());
    expect(await service.findTransfer(auth, 100)).toMatchObject({
      outcome: 'absent',
      coverage: { complete: true, pages: 2, scannedThroughLedger: 200 },
    });
    expect(client.getEvents.mock.calls[1][0]).toEqual({
      filters: [{ contractIds: [contractId] }],
      cursor: eventCursor(149, true),
      limit: 1000,
    });
  });

  it('checks later pages for a matching transaction, not just the first page', async () => {
    const { service, client } = setup();
    const f = await fixture();
    client.getEvents
      .mockResolvedValueOnce(page(eventCursor(149, true)))
      .mockResolvedValueOnce(page(eventCursor(200, true), [f.rpcEvent]));
    client.getTransaction.mockResolvedValue(f.transaction);
    expect(await service.findTransfer(f.auth, 100)).toMatchObject({
      outcome: 'matched',
      coverage: { pages: 2 },
    });
  });

  it.each([
    ['retention', { oldestLedger: 101 }],
    ['stale ledger', { latestLedger: 199 }],
    ['stale time', { latestLedgerCloseTime: '1' }],
    ['missing retention', { oldestLedger: undefined }],
    ['invalid cursor', { cursor: '' }],
  ])('never infers unpaid from %s', async (_, overrides) => {
    const { service, client } = setup();
    client.getEvents.mockResolvedValue(page(undefined, [], overrides));
    expect(
      await service.findTransfer((await fixture()).auth, 100),
    ).toMatchObject({ outcome: 'unknown', coverage: { complete: false } });
  });

  it('does not use a last-event cursor as end-of-ledger coverage', async () => {
    const { service, client } = setup();
    client.getEvents.mockResolvedValue(page(eventCursor(200)));
    expect(
      await service.findTransfer((await fixture()).auth, 100, 1),
    ).toMatchObject({
      outcome: 'unknown',
      coverage: { reason: 'page_limit', scannedThroughLedger: 199 },
    });
  });

  it('returns unknown for repeated cursor, errors, live auth, or changed retention', async () => {
    const { service, client } = setup();
    const { auth } = await fixture();
    client.getEvents.mockResolvedValue(page(eventCursor(149, true)));
    expect((await service.findTransfer(auth, 100)).outcome).toBe('unknown');
    client.getEvents.mockRejectedValueOnce(new Error('RPC unavailable'));
    expect((await service.findTransfer(auth, 100)).outcome).toBe('unknown');
    client.getEvents.mockResolvedValue(page());
    expect(
      (await service.findTransfer({ ...auth, expirationLedger: 300 }, 100, 1))
        .outcome,
    ).toBe('unknown');
    client.getHealth
      .mockResolvedValueOnce({
        status: 'healthy',
        latestLedger: 201,
        oldestLedger: 1,
      })
      .mockResolvedValueOnce({
        status: 'healthy',
        latestLedger: 202,
        oldestLedger: 101,
      });
    expect(await service.findTransfer(auth, 100)).toMatchObject({
      outcome: 'unknown',
      coverage: { reason: 'retention_changed' },
    });
  });

  it('requires retained transaction proof for matching events', async () => {
    const { service, client } = setup();
    const f = await fixture();
    client.getEvents.mockResolvedValue(page(undefined, [f.rpcEvent]));
    client.getTransaction.mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.NOT_FOUND,
    });
    expect(await service.findTransfer(f.auth, 100)).toMatchObject({
      outcome: 'unknown',
      coverage: { reason: 'unresolved_candidate' },
    });
  });

  it('does not infer absence when event and transaction payer disagree', async () => {
    const { service, client } = setup();
    const f = await fixture();
    const other = await paymentFixture({ payer: otherKey, nonce: 999n });
    client.getEvents.mockResolvedValue(
      page(undefined, [{ ...f.rpcEvent, txHash: other.transaction.txHash }]),
    );
    client.getTransaction.mockResolvedValue(other.transaction);
    expect(await service.findTransfer(f.auth, 100)).toMatchObject({
      outcome: 'unknown',
      coverage: { reason: 'unresolved_candidate' },
    });
  });

  it('does not confuse another valid nonce with this charge', async () => {
    const { service, client } = setup();
    const f = await fixture();
    const other = await paymentFixture({ nonce: 999n });
    client.getEvents.mockResolvedValue(page(undefined, [other.rpcEvent]));
    client.getTransaction.mockResolvedValue(other.transaction);
    expect((await service.findTransfer(f.auth, 100)).outcome).toBe('absent');
  });

  it('fails closed on unsupported SAC event formats and RPC network mismatch', async () => {
    const { service, client } = setup();
    const f = await fixture();
    client.getEvents.mockResolvedValue(
      page(undefined, [{ ...f.rpcEvent, value: xdr.ScVal.scvVoid() }]),
    );
    expect((await service.findTransfer(f.auth, 100)).outcome).toBe('unknown');
    client.getNetwork.mockResolvedValue({ passphrase: Networks.PUBLIC });
    expect((await service.findTransfer(f.auth, 100)).outcome).toBe('unknown');
  });
});

describe('fresh replay and settlement lookups', () => {
  it('accepts only a live unconsumed nonce at a fresh consistent state ledger', async () => {
    const { service, client, now } = setup();
    const { auth } = await fixture();
    client.getLatestLedger.mockResolvedValue({
      sequence: 100,
      closeTime: String(now),
    });
    client.getLedgerEntries.mockResolvedValue({
      latestLedger: 100,
      entries: [],
    });
    expect(await service.isPaymentAuthUnconsumed(auth)).toBe(true);
    const nonceKey = client.getLedgerEntries.mock.calls[0][0];
    expect(nonceKey.type).toBe('contractData');
    expect(nonceKey.value.key.type).toBe('scvLedgerKeyNonce');
    expect(nonceKey.value.key.value.nonce.toString()).toBe(auth.nonce);
    client.getLedgerEntries.mockResolvedValueOnce({
      latestLedger: 100,
      entries: [{ key: nonceKey }],
    });
    expect(await service.isPaymentAuthUnconsumed(auth)).toBe(false);
    client.getLedgerEntries.mockResolvedValueOnce({
      latestLedger: 99,
      entries: [],
    });
    expect(await service.isPaymentAuthUnconsumed(auth)).toBe(false);
    client.getLedgerEntries.mockResolvedValueOnce({
      latestLedger: 200,
      entries: [],
    });
    expect(await service.isPaymentAuthUnconsumed(auth)).toBe(false);
    client.getLatestLedger.mockResolvedValueOnce({
      sequence: 200,
      closeTime: String(now),
    });
    expect(await service.isPaymentAuthUnconsumed(auth)).toBe(false);
  });

  it('treats hashes only as lookup hints until proof matches the queried transaction', async () => {
    const { service, client } = setup();
    const f = await fixture();
    expect(await service.getTransferProof('bad', f.auth)).toBeNull();
    client.getTransaction.mockResolvedValue(f.transaction);
    expect(
      await service.getTransferProof(f.transaction.txHash, f.auth),
    ).toMatchObject({ txHash: f.transaction.txHash });
    expect(await service.getTransferProof('a'.repeat(64), f.auth)).toBeNull();
  });
});

describe('RPC metadata compatibility', () => {
  it('matches legacy Soroban operationIndex=0 against envelope and v3 metadata', async () => {
    const { service, client } = setup();
    const f = await fixture();
    const meta = xdr.TransactionMeta.v3(
      new xdr.TransactionMetaV3({
        ext: xdr.ExtensionPoint.v0(),
        txChangesBefore: [],
        txChangesAfter: [],
        operations: [],
        sorobanMeta: new xdr.SorobanTransactionMeta({
          ext: xdr.SorobanTransactionMetaExt.v0(),
          events: [f.event],
          returnValue: xdr.ScVal.scvVoid(),
          diagnosticEvents: [],
        }),
      }),
    );
    client.getEvents.mockResolvedValue(
      page(undefined, [{ ...f.rpcEvent, operationIndex: 0 }]),
    );
    client.getTransaction.mockResolvedValue({
      ...f.transaction,
      resultMetaXdr: meta,
      events: { transactionEventsXdr: [], contractEventsXdr: [] },
    });
    expect((await service.findTransfer(f.auth, 100)).outcome).toBe('matched');
  });

  it('supports muxed amount event maps and fee-bump rewrapping', async () => {
    const { service, client } = setup();
    const f = await fixture();
    const value = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('amount'),
        val: f.rpcEvent.value,
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('to_muxed_id'),
        val: xdr.ScVal.scvU64(xdr.Uint64(1n)),
      }),
    ]);
    const event = new xdr.ContractEvent({
      ext: f.event.ext,
      contractId: f.event.contractId,
      type: f.event.type,
      body: xdr.ContractEventBody.v0(
        new xdr.ContractEventV0({ topics: f.rpcEvent.topic, data: value }),
      ),
    });
    const bumped = TransactionBuilder.buildFeeBumpTransaction(
      otherKey.publicKey(),
      '100',
      f.tx,
      Networks.TESTNET,
    );
    const txHash = Buffer.from(bumped.hash()).toString('hex');
    const meta = xdr.TransactionMeta.v4(
      new xdr.TransactionMetaV4({
        ext: xdr.ExtensionPoint.v0(),
        txChangesBefore: [],
        txChangesAfter: [],
        sorobanMeta: null,
        events: [],
        diagnosticEvents: [],
        operations: [
          new xdr.OperationMetaV2({
            ext: xdr.ExtensionPoint.v0(),
            changes: [],
            events: [event],
          }),
        ],
      }),
    );
    client.getEvents.mockResolvedValue(
      page(undefined, [{ ...f.rpcEvent, value, txHash, operationIndex: 0 }]),
    );
    client.getTransaction.mockResolvedValue({
      ...f.transaction,
      txHash,
      envelopeXdr: bumped.toEnvelope(),
      resultMetaXdr: meta,
    });
    const result = await service.findTransfer(f.auth, 100);
    expect(result.outcome).toBe('matched');
    if (result.outcome === 'matched') {
      expect(service.matchesStoredTransferProof(result.proof, f.auth)).toBe(
        true,
      );
      expect(
        service.matchesStoredTransferProof(
          {
            ...result.proof,
            resultMetaXdr: xdr.TransactionMeta.operations([]).toXdr('base64'),
          },
          f.auth,
        ),
      ).toBe(false);
    }
  });
});

describe('payout primitives', () => {
  const batchId = '12345678-1234-1234-1234-123456789012';
  const operations = [{ destination: otherKey.publicKey(), amount: '1234567' }];

  it('builds but does not submit a signed, bounded testnet payout', async () => {
    const { service, client, now } = setup(true);
    const built = await service.buildPayout(operations, batchId);
    expect(built).toMatchObject({
      startLedger: 201,
      maxTime: String(now + 300),
      opCount: 1,
      totalAmount: '1234567',
    });
    expect(service.decodePayoutOperations(built.envelopeXdr)).toEqual(
      operations,
    );
    const tx = TransactionBuilder.fromXDR(built.envelopeXdr, Networks.TESTNET);
    if (!(tx instanceof Transaction))
      throw new Error('Expected classic transaction');
    expect(tx.timeBounds?.maxTime).toBe(String(now + 300));
    expect(client.sendTransaction).not.toHaveBeenCalled();
    await service.sendPayout(built.envelopeXdr, built.txHash);
    expect(client.sendTransaction).toHaveBeenCalledTimes(1);
    await expect(
      service.sendPayout(built.envelopeXdr, '0'.repeat(64)),
    ).rejects.toThrow('hash or signature');
  });

  it('enforces opt-in, testnet, <=100 ops, positive amounts and the configured asset', async () => {
    await expect(
      setup().service.buildPayout(operations, batchId),
    ).rejects.toThrow('not enabled');
    const { service, stellar, client } = setup(true);
    await expect(
      service.buildPayout(Array(101).fill(operations[0]), batchId),
    ).rejects.toThrow();
    await expect(
      service.buildPayout([{ ...operations[0], amount: '0' }], batchId),
    ).rejects.toThrow();
    stellar.usdcAsset = new Asset('WRONG', otherKey.publicKey());
    await expect(service.buildPayout(operations, batchId)).rejects.toThrow(
      'SAC mismatch',
    );
    expect(client.sendTransaction).not.toHaveBeenCalled();
  });

  it.each([
    ['retained and closed', {}, 'absent'],
    ['outside retention', { oldestLedger: 101 }, 'unknown'],
    ['ledger not beyond max_time', { latestLedgerCloseTime: 0 }, 'unknown'],
    ['stale latest ledger', { latestLedger: 99 }, 'unknown'],
  ])('NOT_FOUND: %s', async (_, overrides, outcome) => {
    const { service, client, now } = setup();
    const txHash = 'a'.repeat(64);
    client.getTransaction.mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.NOT_FOUND,
      txHash,
      latestLedger: 201,
      oldestLedger: 1,
      latestLedgerCloseTime: now,
      ...overrides,
    });
    expect(
      (await service.observePayout(txHash, 100, String(now - 1))).outcome,
    ).toBe(outcome);
  });

  it('does not infer payout absence from a local timeout while RPC close time equals max_time', async () => {
    const { service, client, now } = setup();
    client.getTransaction.mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.NOT_FOUND,
      txHash: 'a'.repeat(64),
      latestLedger: 201,
      oldestLedger: 1,
      latestLedgerCloseTime: now - 10,
    });
    expect(
      await service.observePayout('a'.repeat(64), 100, String(now - 10)),
    ).toMatchObject({
      outcome: 'unknown',
      coverage: { reason: 'timebound_still_live' },
    });
  });

  it('returns durable transaction evidence for success and failure', async () => {
    const { service, client } = setup();
    const f = await fixture();
    client.getTransaction.mockResolvedValue(f.transaction);
    expect(
      (await service.observePayout(f.transaction.txHash, 100, '100')).outcome,
    ).toBe('confirmed');
    client.getTransaction.mockResolvedValue({
      ...f.transaction,
      status: rpc.Api.GetTransactionStatus.FAILED,
      resultXdr: new xdr.TransactionResult({
        feeCharged: xdr.Int64(100n),
        result: xdr.TransactionResultResult.txFailed([]),
        ext: xdr.TransactionResultExt.v0(),
      }),
    });
    expect(
      (await service.observePayout(f.transaction.txHash, 100, '100')).outcome,
    ).toBe('failed');
  });

  it('reads balance directly every time and fails closed without an authorized trustline', async () => {
    const { service, client } = setup();
    client.getLedgerEntries.mockImplementation(async (key: xdr.LedgerKey) => ({
      latestLedger: 201,
      entries: [
        {
          key,
          val: {
            type: 'trustline',
            value: {
              flags: xdr.TrustLineFlags.authorizedFlag.value,
              balance: 10000000n,
            },
          },
        },
      ],
    }));
    expect(await service.getTreasuryBalance()).toEqual({
      amount: '10000000',
      ledger: 201,
    });
    await service.getTreasuryBalance();
    expect(client.getLedgerEntries).toHaveBeenCalledTimes(2);
    client.getLedgerEntries.mockResolvedValue({
      latestLedger: 201,
      entries: [],
    });
    await expect(service.getTreasuryBalance()).rejects.toThrow(
      'trustline unavailable',
    );
  });
});
