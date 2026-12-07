import type { ConfigService } from '@nestjs/config';
import { Networks } from '@stellar/stellar-sdk';
import type { PaymentPayload } from '@x402/core/types';
import { randomUUID } from 'node:crypto';

import { ReconciliationStatus } from '@/api/payout/entities/payout-batch.entity';
import {
  RequestSnapshotSource,
  ServiceRequestEntity,
  ServiceRequestStatus as Status,
} from '@/api/provider/entities/service-request.entity';
import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import {
  asset,
  contractId,
  payerKey,
  paymentFixture,
  treasuryKey,
} from '@/infra/stellar/__fixtures__/payment';
import { extractTransferAuth } from '@/infra/stellar/payment-auth';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import { buildBazaarExtension } from '@/infra/x402/bazaar';
import { X402Service } from '@/infra/x402/x402.service';
import { isRetryableFailure } from './gateway-request.state';
import type { RequestIdentity, Reservation } from './gateway-request.store';
import { GatewayService, transactionHint } from './gateway.service';
import { newResultToken, resultTokenHash } from './result-capability';

const body = { hello: 'world', options: { b: 2, a: 1 } };
const options = () => ({
  idempotencyKey: 'request-key',
  resultToken: newResultToken(),
});
const providerResponse = {
  status: 200,
  headers: { 'content-type': 'application/json; charset=utf-8' },
  data: '{"private":"provider-result"}',
};

function memoryStore() {
  const rows: ServiceRequestEntity[] = [];
  const copy = (row?: ServiceRequestEntity) =>
    row ? new ServiceRequestEntity({ ...row }) : null;
  const idem = (identity: RequestIdentity) =>
    [...rows]
      .reverse()
      .find(
        (row) =>
          row.network === identity.network &&
          row.payer === identity.payer &&
          row.serviceId === identity.serviceId &&
          row.idempotencyKey === identity.idempotencyKey,
      );
  const store = {
    findByPaymentHash: jest.fn(async (hash: string) =>
      copy(rows.find((row) => row.paymentHash === hash)),
    ),
    findByRequestId: jest.fn(async (id: string) =>
      copy(rows.find((row) => row.requestId === id)),
    ),
    findByIdempotency: jest.fn(async (identity: RequestIdentity) =>
      copy(idem(identity)),
    ),
    reserve: jest.fn(
      async (
        data: Partial<ServiceRequestEntity>,
        latest: number,
        limit: number,
      ): Promise<Reservation> => {
        // Atomic in-memory admission model; separate store tests assert SQL locking/CAS.
        const payment = rows.find(
          (row) => row.paymentHash === data.paymentHash,
        );
        if (payment) return { kind: 'payment', row: copy(payment)! };
        const prior = data.idempotencyKey
          ? idem(data as RequestIdentity)
          : undefined;
        if (
          prior &&
          (!isRetryableFailure(prior) ||
            prior.requestFingerprint !== data.requestFingerprint)
        )
          return { kind: 'idempotency', row: copy(prior)! };
        const active = rows.filter(
          (row) =>
            row.payer === data.payer &&
            row.network === data.network &&
            ([Status.SETTLING, Status.SETTLE_UNKNOWN].includes(row.status) ||
              ([Status.CREATED, Status.VERIFIED, Status.FORWARDED].includes(
                row.status,
              ) &&
                Number(row.authExpirationLedger) > latest)),
        );
        if (active.length >= limit) return { kind: 'limited' };
        const row = new ServiceRequestEntity({
          ...data,
          id: randomUUID() as Uuid,
          reconciliationStatus: ReconciliationStatus.PENDING,
        });
        rows.push(row);
        return { kind: 'created', row: copy(row)! };
      },
    ),
    transition: jest.fn(
      async (
        id: string,
        from: Status[],
        patch: Partial<ServiceRequestEntity>,
      ) => {
        const row = rows.find(
          (item) => item.requestId === id && from.includes(item.status),
        );
        if (!row) return false;
        Object.assign(row, patch);
        return true;
      },
    ),
  };
  return { rows, store };
}

async function createGateway() {
  const fixtures = await Promise.all(
    [1n, 2n, 3n, 4n, 5n].map((nonce) => paymentFixture({ nonce })),
  );
  const service = new ServiceEntity({
    id: randomUUID() as Uuid,
    userId: randomUUID() as Uuid,
    slug: 'echo',
    name: 'Echo',
    category: 'test',
    inputFormat: { message: 'hello' },
    outputFormat: { echoed: 'hello' },
    status: ServiceStatus.ACTIVE,
    priceAmount: '100000',
    payoutWallet: treasuryKey.publicKey(),
    endpointUrl: 'https://provider.example/echo',
    timeoutMs: 30000,
  });
  const config: Record<string, unknown> = {
    'app.url': 'http://localhost:3000',
    'stellar.explorerUrl': 'https://stellar.expert/explorer/testnet',
    'x402.maxConcurrentPerPayer': 3,
    'x402.settleTimeoutMs': 35000,
  };
  const configService = {
    get: (key: string) => config[key],
  } as unknown as ConfigService<AllConfigType>;
  const realX402 = new X402Service(
    {
      getOrThrow: () => ({
        network: 'stellar:testnet',
        gatewayTreasuryAddress: treasuryKey.publicKey(),
      }),
    } as never,
    {
      usdcContractId: contractId,
      networkPassphrase: Networks.TESTNET,
    } as never,
  );
  const realLedger = new UsdcLedgerService(
    {
      usdcContractId: contractId,
      networkPassphrase: Networks.TESTNET,
      usdcAsset: asset,
    } as never,
    {
      getOrThrow: () => ({ enabled: false }),
      get: () => treasuryKey.publicKey(),
    } as never,
  );
  const { rows, store } = memoryStore();
  const ledger = {
    getLatestLedger: jest.fn().mockResolvedValue({ sequence: 100 }),
    isPaymentAuthUnconsumed: jest.fn().mockResolvedValue(true),
    getTransferProof: jest.fn(async (hash, auth) => {
      const fixture = fixtures.find((item) => item.transaction.txHash === hash);
      return fixture
        ? realLedger.proveTransfer(fixture.transaction, auth)
        : null;
    }),
    matchesStoredTransferProof: jest.fn(
      realLedger.matchesStoredTransferProof.bind(realLedger),
    ),
  };
  const x402 = {
    isAvailable: jest.fn().mockReturnValue(true),
    calculateFee: jest.fn().mockReturnValue(10000n),
    maxResponseBytes: 1024,
    decodePaymentSignature: jest.fn((header: string) => {
      const fixture = fixtures[Number(header.slice(1))];
      if (!fixture) throw new Error('secret malformed header');
      return fixture.payload;
    }),
    extractPaymentAuth: jest.fn(realX402.extractPaymentAuth.bind(realX402)),
    buildRequirements: jest
      .fn()
      .mockResolvedValue([fixtures[0].payload.accepted]),
    findMatchingRequirements: jest
      .fn()
      .mockReturnValue(fixtures[0].payload.accepted),
    verifyPayment: jest
      .fn()
      .mockResolvedValue({ isValid: true, payer: payerKey.publicKey() }),
    settlePayment: jest.fn(async (payload: PaymentPayload) => {
      const fixture = fixtures.find((item) => item.payload === payload)!;
      const row = rows.find(
        (item) =>
          item.authNonce ===
          extractTransferAuth(fixture.tx, contractId, Networks.TESTNET).nonce,
      )!;
      expect(row.status).toBe(Status.SETTLING);
      expect(row.responseBody).not.toBeUndefined();
      return {
        success: true,
        transaction: fixture.transaction.txHash,
        network: 'stellar:testnet',
      };
    }),
    createPaymentRequired: jest.fn().mockResolvedValue({
      x402Version: 2,
      accepts: [fixtures[0].payload.accepted],
    }),
    encodePaymentRequired: jest.fn().mockReturnValue('payment-required'),
    encodePaymentResponse: jest.fn().mockReturnValue('payment-response'),
  };
  const provider = { forward: jest.fn().mockResolvedValue(providerResponse) };
  const services = { find: jest.fn().mockResolvedValue([service]) };
  const gateway = new GatewayService(
    services as never,
    store as never,
    x402 as never,
    provider as never,
    configService,
    ledger as never,
  );
  return {
    gateway,
    rows,
    store,
    provider,
    x402,
    services,
    service,
    config,
    ledger,
    fixtures,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function until(check: () => boolean) {
  for (let n = 0; n < 30 && !check(); n++)
    await new Promise<void>((done) => setImmediate(done));
  expect(check()).toBe(true);
}

describe('gateway admission', () => {
  it('challenges without creating/forwarding and adds request/cache headers', async () => {
    const h = await createGateway();
    const result = await h.gateway.call('echo', body);
    expect(result).toMatchObject({
      status: 402,
      headers: {
        'PAYMENT-REQUIRED': 'payment-required',
        'Cache-Control': 'no-store',
      },
    });
    expect(result.headers?.['X-Steai-Request-Id']).toMatch(/^[a-f0-9-]{36}$/);
    expect(result.headers).not.toHaveProperty('X-Steai-Result-Token');
    expect(h.x402.createPaymentRequired).toHaveBeenCalledWith(
      [h.fixtures[0].payload.accepted],
      'http://localhost:3000/v1/gateway/services/echo/call',
      'Echo',
      undefined,
      buildBazaarExtension(h.service),
      { serviceName: 'Echo', tags: ['test'] },
    );
    expect(h.x402.encodePaymentRequired).toHaveBeenCalledWith(result.body);
    expect(h.x402.verifyPayment).not.toHaveBeenCalled();
    expect(h.x402.settlePayment).not.toHaveBeenCalled();
    expect(h.provider.forward).not.toHaveBeenCalled();
    expect(h.rows).toHaveLength(0);
  });

  it('returns 404 for missing/inactive services and 503 when unconfigured', async () => {
    const h = await createGateway();
    h.services.find.mockResolvedValueOnce([]);
    expect((await h.gateway.call('missing', body)).status).toBe(404);
    h.service.status = ServiceStatus.PAUSED;
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(404);
    h.service.status = ServiceStatus.ACTIVE;
    h.x402.isAvailable.mockReturnValue(false);
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(503);
  });

  it.each([
    { idempotencyKey: '' },
    { idempotencyKey: 'x'.repeat(101) },
    { idempotencyKey: 'with space' },
    { resultToken: 'weak' },
  ])('rejects malformed headers without forwarding', async (invalid) => {
    const h = await createGateway();
    expect((await h.gateway.call('echo', body, 'p0', invalid)).status).toBe(
      400,
    );
    expect(h.provider.forward).not.toHaveBeenCalled();
  });

  it('rejects non-JSON input, malformed auth, mismatched requirements, invalid/payer-mismatched verification and expired auth', async () => {
    const h = await createGateway();
    expect((await h.gateway.call('echo', { notJson: 1n }, 'p0')).status).toBe(
      400,
    );
    expect((await h.gateway.call('echo', body, 'malformed')).status).toBe(402);
    h.x402.extractPaymentAuth.mockImplementationOnce(() => {
      throw new Error('raw credentials');
    });
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(402);
    h.x402.findMatchingRequirements.mockReturnValueOnce(undefined);
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(402);
    h.x402.verifyPayment.mockResolvedValueOnce({
      isValid: false,
      payer: payerKey.publicKey(),
    });
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(402);
    h.x402.verifyPayment.mockResolvedValueOnce({
      isValid: true,
      payer: treasuryKey.publicKey(),
    });
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(402);
    h.ledger.getLatestLedger.mockResolvedValue({ sequence: 200 });
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(402);
    expect(h.rows).toHaveLength(0);
    expect(h.provider.forward).not.toHaveBeenCalled();
  });

  it('sanitizes verification/database errors without claiming an existing payment unpaid', async () => {
    const h = await createGateway();
    h.x402.verifyPayment.mockRejectedValueOnce(
      new Error('sensitive headers and credentials'),
    );
    const response = await h.gateway.call('echo', body, 'p0');
    expect(response).toMatchObject({
      status: 503,
      body: { charged: 'unknown' },
    });
    expect(JSON.stringify(response)).not.toContain('sensitive');
    h.store.findByPaymentHash.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    expect(await h.gateway.call('echo', body, 'p0')).toMatchObject({
      status: 503,
      body: { charged: 'unknown' },
    });
  });

  it('persists snapshots, independent token hash, bounded response and settling before charging', async () => {
    const h = await createGateway();
    const response = await h.gateway.call('echo', body, 'p0');
    expect(response).toMatchObject({
      status: 200,
      headers: { 'PAYMENT-RESPONSE': 'payment-response' },
      body: { private: 'provider-result' },
    });
    const token = response.headers!['X-Steai-Result-Token'];
    const row = h.rows[0];
    expect(row).toMatchObject({
      status: Status.SETTLED,
      snapshotSource: RequestSnapshotSource.CAPTURED,
      providerUserId: h.service.userId,
      payoutWallet: h.service.payoutWallet,
      resultTokenHash: resultTokenHash(token),
      reconciliationStatus: ReconciliationStatus.MATCHED,
      authNonce: '1',
      startLedger: 100,
      authExpirationLedger: '200',
      providerAmount: '100000',
      feeAmount: '10000',
      totalAmount: '110000',
    });
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.requestId).toBe(response.headers!['X-Steai-Request-Id']);
    expect(row.reconciliationProof).toBeTruthy();
    expect(h.x402.settlePayment).toHaveBeenCalledTimes(1);
  });
});

describe('provider outcomes', () => {
  it.each(['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET'])(
    'handles transport failure %s without settlement',
    async (code) => {
      const h = await createGateway();
      const opts = options();
      h.provider.forward.mockRejectedValue({
        code,
        message: 'secret transport headers',
      });
      const response = await h.gateway.call('echo', body, 'p0', opts);
      expect(response).toMatchObject({
        status: 424,
        body: {
          charged: false,
          status:
            code === 'ECONNRESET' ? 'provider_failed' : 'provider_timeout',
        },
      });
      expect(h.x402.settlePayment).not.toHaveBeenCalled();
      expect(JSON.stringify(response)).not.toContain('secret transport');
      expect(JSON.stringify(h.rows[0])).not.toContain('secret transport');
      const retry = await h.gateway.call('echo', body, 'p0', opts);
      expect(retry.status).toBe(response.status);
      expect(h.provider.forward).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    { ...providerResponse, status: 503 },
    { ...providerResponse, status: 302 },
    { ...providerResponse, headers: { 'content-type': 'text/plain' } },
    { ...providerResponse, data: '{ malformed' },
    { ...providerResponse, data: undefined },
    { ...providerResponse, data: { value: NaN } },
    { ...providerResponse, data: '"' + '🙂'.repeat(300) + '"' },
  ])('rejects provider invalid/status/oversized output', async (response) => {
    const h = await createGateway();
    h.provider.forward.mockResolvedValue(response);
    expect(await h.gateway.call('echo', body, 'p0')).toMatchObject({
      status: 424,
      body: { charged: false, status: 'provider_failed' },
    });
    expect(h.x402.settlePayment).not.toHaveBeenCalled();
    expect(h.rows[0].status).toBe(Status.PROVIDER_FAILED);
  });

  it.each([null, 'a string', true, 12, [1, 2], { hello: 'world' }])(
    'supports bounded JSON scalars and containers',
    async (value) => {
      const h = await createGateway();
      h.provider.forward.mockResolvedValue({
        ...providerResponse,
        data: JSON.stringify(value),
      });
      const response = await h.gateway.call('echo', body, 'p0');
      expect(response.status).toBe(200);
      expect(response.body).toEqual(value);
      const status = await h.gateway.getRequestStatus(
        h.rows[0].requestId,
        response.headers!['X-Steai-Result-Token'],
      );
      expect(status.body).toHaveProperty('result', value);
    },
  );

  it('does not submit if response persistence or SETTLING transition fails', async () => {
    const h = await createGateway();
    const original = h.store.transition.getMockImplementation()!;
    h.store.transition.mockImplementation(async (id, from, patch) => {
      if (patch.responseBody !== undefined) throw new Error('DB write failed');
      return original(id, from, patch);
    });
    expect(await h.gateway.call('echo', body, 'p0')).toMatchObject({
      status: 503,
      body: { charged: false },
    });
    expect(h.x402.settlePayment).not.toHaveBeenCalled();
    h.store.transition.mockImplementation(async (id, from, patch) =>
      patch.status === Status.SETTLING ? false : original(id, from, patch),
    );
    expect((await h.gateway.call('echo', body, 'p1')).status).toBe(202);
    expect(h.x402.settlePayment).not.toHaveBeenCalled();
  });
});

describe('ambiguous settlement and CAS races', () => {
  it.each([
    { success: false },
    { success: true, transaction: 'bad-hash' },
    {
      errorReason: 'transaction_failed',
      transaction: 'a'.repeat(64),
      network: 'stellar:testnet',
    },
  ])(
    'withholds results for unproved facilitator outcomes',
    async (settlement) => {
      const h = await createGateway();
      h.x402.settlePayment.mockResolvedValue(settlement as never);
      const response = await h.gateway.call('echo', body, 'p0');
      expect(response).toMatchObject({
        status: 202,
        body: { charged: 'unknown', status: 'pending' },
      });
      expect(JSON.stringify(response.body)).not.toContain('provider-result');
      expect(h.rows[0].status).toBe(Status.SETTLE_UNKNOWN);
      expect(h.rows[0].responseBody).toEqual({ private: 'provider-result' });
      expect(
        await h.gateway.getRequestStatus(
          h.rows[0].requestId,
          response.headers!['X-Steai-Result-Token'],
        ),
      ).not.toHaveProperty('body.result');
    },
  );

  it('treats structural SettleError as unknown, preserving only a validated transaction hint', async () => {
    const h = await createGateway();
    h.ledger.getTransferProof.mockResolvedValue(null);
    h.x402.settlePayment.mockRejectedValue({
      name: 'SettleError',
      transaction: h.fixtures[0].transaction.txHash,
      errorReason: 'polling_timeout',
      message: 'raw credentials',
    });
    const response = await h.gateway.call('echo', body, 'p0');
    expect(response).toMatchObject({
      status: 202,
      body: { charged: 'unknown', txHash: h.fixtures[0].transaction.txHash },
    });
    expect(h.rows[0].txHash).toBe(h.fixtures[0].transaction.txHash);
    expect(JSON.stringify(h.rows[0])).not.toContain('raw credentials');
  });

  it('requires chain proof even on success:true; chain proof can resolve a misleading success:false', async () => {
    const h = await createGateway();
    h.ledger.getTransferProof.mockRejectedValueOnce(new Error('RPC offline'));
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(202);
    h.x402.settlePayment.mockResolvedValue({
      success: false,
      transaction: h.fixtures[1].transaction.txHash,
      network: 'stellar:testnet',
    });
    expect((await h.gateway.call('echo', body, 'p1')).status).toBe(200);
    expect(h.rows[1].status).toBe(Status.SETTLED);
  });

  it('returns unknown if the post-submission DB save fails, including a lost successful commit acknowledgement', async () => {
    const h = await createGateway();
    const opts = options();
    const original = h.store.transition.getMockImplementation()!;
    h.store.transition.mockImplementation(async (id, from, patch) => {
      const result = await original(id, from, patch);
      if (patch.status === Status.SETTLED)
        throw new Error('commit acknowledgement lost');
      return result;
    });
    expect(await h.gateway.call('echo', body, 'p0', opts)).toMatchObject({
      status: 202,
      body: { charged: 'unknown', txHash: h.fixtures[0].transaction.txHash },
    });
    expect(h.rows[0].status).toBe(Status.SETTLED);
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(200);
    expect(h.x402.settlePayment).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite an already recovered SETTLED row with a late unknown result', async () => {
    const h = await createGateway();
    const opts = options();
    h.x402.settlePayment.mockImplementation(async () => {
      const row = h.rows[0];
      const auth = extractTransferAuth(
        h.fixtures[0].tx,
        contractId,
        Networks.TESTNET,
      );
      const proof = await h.ledger.getTransferProof(
        h.fixtures[0].transaction.txHash,
        auth,
      );
      Object.assign(row, {
        status: Status.SETTLED,
        txHash: proof!.txHash,
        reconciliationStatus: ReconciliationStatus.MATCHED,
        reconciliationProof: proof,
        paymentResponse: 'recovered-payment-response',
      });
      throw new Error('late timeout');
    });
    const response = await h.gateway.call('echo', body, 'p0', opts);
    expect(response).toMatchObject({
      status: 200,
      body: { private: 'provider-result' },
    });
    expect(h.rows[0].status).toBe(Status.SETTLED);
  });

  it('bounds a stalled chain-proof lookup', async () => {
    const h = await createGateway();
    h.config['x402.settleTimeoutMs'] = 5;
    h.ledger.getTransferProof.mockImplementation(
      () => new Promise(() => undefined),
    );
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(202);
  });
});

describe('result capability, privacy and replay', () => {
  it('routes historical paid replays by service ID and fresh calls to the live slug owner', async () => {
    const h = await createGateway();
    const opts = options();
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(200);
    const replacement = new ServiceEntity({
      ...h.service,
      id: randomUUID() as Uuid,
      userId: randomUUID() as Uuid,
    });
    h.service.deletedAt = new Date();
    expect((await h.gateway.call('echo', body, 'p1')).status).toBe(404);
    h.services.find.mockResolvedValue([h.service, replacement]);
    for (const payment of ['p0', 'p1']) {
      // Same payment hash, then fresh authorization with original idempotency key.
      expect(await h.gateway.call('echo', body, payment, opts)).toMatchObject({
        status: 200,
        body: { private: 'provider-result' },
        headers: { 'X-Steai-Idempotent-Replay': 'true' },
      });
    }
    expect(h.provider.forward).toHaveBeenCalledTimes(1);
    expect(
      (
        await h.gateway.call('echo', body, 'p2', {
          ...options(),
          idempotencyKey: 'new-call',
        })
      ).status,
    ).toBe(200);
    expect(h.rows.map((row) => row.serviceId)).toEqual([
      h.service.id,
      replacement.id,
    ]);
    expect(h.rows[1].providerUserId).toBe(replacement.userId);
  });

  it('never authorizes cached bodies with public signed auth alone; token replay survives pause/price edits/outage', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    h.service.status = ServiceStatus.PAUSED;
    h.service.priceAmount = '999999';
    h.x402.isAvailable.mockReturnValue(false);
    expect(
      await h.gateway.call('echo', body, 'p0', {
        idempotencyKey: opts.idempotencyKey,
      }),
    ).toMatchObject({
      status: 409,
      body: { code: 'replay_authorization_required' },
    });
    expect(
      (
        await h.gateway.call('echo', body, 'p0', {
          ...opts,
          resultToken: newResultToken(),
        })
      ).status,
    ).toBe(409);
    expect(
      await h.gateway.call(
        'echo',
        { options: { a: 1, b: 2 }, hello: 'world' },
        'p0',
        opts,
      ),
    ).toMatchObject({
      status: 200,
      body: { private: 'provider-result' },
      headers: { 'X-Steai-Idempotent-Replay': 'true' },
    });
    expect(h.x402.verifyPayment).toHaveBeenCalledTimes(1);
    expect(h.provider.forward).toHaveBeenCalledTimes(1);
    expect(h.x402.buildRequirements).toHaveBeenCalledTimes(1);
    expect(h.store.reserve).toHaveBeenCalledTimes(1);
  });

  it('rejects changed body/service/key for the same payment before verification', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    expect(
      await h.gateway.call('echo', { changed: true }, 'p0', opts),
    ).toMatchObject({
      status: 409,
      body: { code: 'payment_request_conflict' },
    });
    expect(
      await h.gateway.call('echo', body, 'p0', {
        ...opts,
        idempotencyKey: 'changed',
      }),
    ).toMatchObject({
      status: 409,
      body: { code: 'payment_identity_conflict' },
    });
    h.services.find.mockResolvedValue([
      new ServiceEntity({ ...h.service, id: randomUUID() as Uuid }),
    ]);
    expect(
      (await h.gateway.call('other-service', body, 'p0', opts)).status,
    ).toBe(409);
    expect(h.x402.verifyPayment).toHaveBeenCalledTimes(1);
  });

  it('rejects public unconsumed auth from a failed envelope without the independent result token', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    // A failed on-chain transaction exposes valid auth while rolling back its nonce.
    h.ledger.isPaymentAuthUnconsumed.mockResolvedValue(true);
    const leakedAuthReplay = await h.gateway.call('echo', body, 'p1', {
      idempotencyKey: opts.idempotencyKey,
    });
    expect(leakedAuthReplay).toMatchObject({
      status: 409,
      body: { code: 'replay_authorization_required' },
    });
    expect(JSON.stringify(leakedAuthReplay)).not.toContain('provider-result');
    expect(h.x402.verifyPayment).toHaveBeenCalledTimes(1);
    expect(h.x402.settlePayment).toHaveBeenCalledTimes(1);
    expect(h.rows).toHaveLength(1);
    expect(await h.gateway.call('echo', body, 'p1', opts)).toMatchObject({
      status: 200,
      body: { private: 'provider-result' },
    });
    // The same authorization rule holds if the competing row appears at admission.
    h.store.findByIdempotency.mockResolvedValueOnce(null);
    h.store.reserve.mockResolvedValueOnce({
      kind: 'idempotency',
      row: h.rows[0],
    });
    expect(
      await h.gateway.call('echo', body, 'p1', {
        idempotencyKey: opts.idempotencyKey,
      }),
    ).toMatchObject({
      status: 409,
      body: { code: 'replay_authorization_required' },
    });
  });

  it('rejects idempotency key reuse for another body, even after a failed attempt; retry requires new auth', async () => {
    const h = await createGateway();
    const opts = options();
    h.provider.forward.mockRejectedValueOnce(new Error('offline'));
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(424);
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(424);
    expect(
      (await h.gateway.call('echo', { changed: true }, 'p1', opts)).status,
    ).toBe(409);
    expect((await h.gateway.call('echo', body, 'p1', opts)).status).toBe(200);
    expect(h.provider.forward).toHaveBeenCalledTimes(2);
    expect(h.x402.settlePayment).toHaveBeenCalledTimes(1);
  });

  it('distinguishes JSON null from an empty object in request identity', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', null, 'p0', opts);
    expect((await h.gateway.call('echo', {}, 'p0', opts)).status).toBe(409);
    expect(h.provider.forward).toHaveBeenCalledWith(
      h.service,
      null,
      expect.any(String),
    );
  });

  it('exposes only minimal public status, and releases a confirmed result only to its token holder', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    const id = h.rows[0].requestId;
    const status = await h.gateway.getRequestStatus(id);
    expect(Object.keys(status.body as object).sort()).toEqual([
      'charged',
      'explorerUrl',
      'requestId',
      'status',
      'txHash',
    ]);
    expect(status.body).toMatchObject({ charged: true, status: 'settled' });
    expect(JSON.stringify(status)).not.toContain(payerKey.publicKey());
    expect(JSON.stringify(status)).not.toContain('provider-result');
    expect(
      await h.gateway.getRequestStatus(id, newResultToken()),
    ).not.toHaveProperty('body.result');
    expect(
      await h.gateway.getRequestStatus(id, opts.resultToken),
    ).toHaveProperty('body.result', { private: 'provider-result' });
    expect((await h.gateway.getRequestStatus('bad-id')).status).toBe(404);
    expect((await h.gateway.getRequestStatus(randomUUID())).status).toBe(404);
    h.store.findByRequestId.mockRejectedValueOnce(new Error('DB secrets'));
    expect((await h.gateway.getRequestStatus(id)).status).toBe(503);
    h.rows[0].reconciliationProof = null;
    expect(
      await h.gateway.getRequestStatus(id, opts.resultToken),
    ).toMatchObject({ body: { charged: 'unknown' } });
    expect(
      await h.gateway.getRequestStatus(id, opts.resultToken),
    ).not.toHaveProperty('body.result');
  });

  it('keeps legacy SETTLE_FAILED without proof unknown and non-retryable', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    Object.assign(h.rows[0], {
      status: Status.SETTLE_FAILED,
      reconciliationProof: null,
    });
    expect(await h.gateway.getRequestStatus(h.rows[0].requestId)).toMatchObject(
      { body: { charged: 'unknown' } },
    );
    expect((await h.gateway.call('echo', body, 'p1', opts)).status).toBe(409);
    expect(h.rows).toHaveLength(1);
  });
});

describe('additional rejection and race branches', () => {
  it('rejects all payment-only replay attempts regardless of expiry or nonce state', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    h.ledger.getLatestLedger.mockResolvedValueOnce({ sequence: 200 });
    expect(
      await h.gateway.call('echo', body, 'p1', {
        idempotencyKey: opts.idempotencyKey,
      }),
    ).toMatchObject({
      status: 409,
      body: { code: 'replay_authorization_required' },
    });
    h.ledger.isPaymentAuthUnconsumed.mockResolvedValueOnce(false);
    expect(
      (
        await h.gateway.call('echo', body, 'p1', {
          idempotencyKey: opts.idempotencyKey,
        })
      ).status,
    ).toBe(409);
  });

  it('rechecks committed replays when verification loses a race to the original settlement', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    h.store.findByPaymentHash.mockResolvedValueOnce(null);
    h.store.findByIdempotency.mockResolvedValueOnce(null);
    h.x402.verifyPayment.mockResolvedValueOnce({
      isValid: false,
      payer: payerKey.publicKey(),
    });
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(200);
    h.store.findByIdempotency.mockResolvedValueOnce(null);
    h.ledger.isPaymentAuthUnconsumed.mockResolvedValueOnce(false);
    expect((await h.gateway.call('echo', body, 'p1', opts)).status).toBe(200);
    expect(h.provider.forward).toHaveBeenCalledTimes(1);
    const fresh = await createGateway();
    fresh.ledger.isPaymentAuthUnconsumed.mockResolvedValueOnce(false);
    expect((await fresh.gateway.call('echo', body, 'p0')).status).toBe(402);
    expect(fresh.provider.forward).not.toHaveBeenCalled();
  });

  it('rechecks identities after a race between fast lookup and locked admission', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    h.store.findByPaymentHash.mockResolvedValueOnce(null);
    h.store.findByIdempotency.mockResolvedValueOnce(null);
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(200);
    h.store.findByIdempotency.mockResolvedValueOnce(null);
    expect(
      await h.gateway.call('echo', { changed: true }, 'p1', opts),
    ).toMatchObject({
      status: 409,
      body: { code: 'idempotency_body_conflict' },
    });
    h.store.findByIdempotency.mockResolvedValueOnce(null);
    h.ledger.isPaymentAuthUnconsumed.mockResolvedValueOnce(false);
    expect(
      (
        await h.gateway.call('echo', body, 'p1', {
          idempotencyKey: opts.idempotencyKey,
        })
      ).status,
    ).toBe(409);
    expect(h.provider.forward).toHaveBeenCalledTimes(1);
  });

  it('does not forward or settle if a pre-submit CAS loses, including a missing reload', async () => {
    const h = await createGateway();
    const original = h.store.transition.getMockImplementation()!;
    h.store.transition.mockResolvedValueOnce(false);
    h.store.findByRequestId.mockResolvedValueOnce(null);
    expect((await h.gateway.call('echo', body, 'p0')).status).toBe(202);
    expect(h.provider.forward).not.toHaveBeenCalled();
    h.store.transition.mockImplementation(async (id, from, patch) =>
      patch.responseBody !== undefined ? false : original(id, from, patch),
    );
    expect((await h.gateway.call('echo', body, 'p1')).status).toBe(202);
    expect(h.x402.settlePayment).not.toHaveBeenCalled();
  });

  it('handles malformed stored proof without exposing a result or failing status', async () => {
    const h = await createGateway();
    const opts = options();
    await h.gateway.call('echo', body, 'p0', opts);
    h.rows[0].reconciliationProof = { version: 1, auth: null };
    expect(
      await h.gateway.getRequestStatus(h.rows[0].requestId, opts.resultToken),
    ).toMatchObject({ status: 200, body: { charged: 'unknown' } });
  });

  it('does not overwrite a recovery terminal state on late successful settlement', async () => {
    const h = await createGateway();
    const opts = options();
    const original = h.store.transition.getMockImplementation()!;
    h.store.transition.mockImplementation(async (id, from, patch) => {
      if (patch.status === Status.SETTLED) {
        const row = h.rows[0];
        Object.assign(row, {
          status: Status.SETTLED,
          txHash: patch.txHash,
          reconciliationStatus: patch.reconciliationStatus,
          reconciliationProof: patch.reconciliationProof,
          paymentResponse: 'recovery-response',
        });
        return false;
      }
      return original(id, from, patch);
    });
    expect(await h.gateway.call('echo', body, 'p0', opts)).toMatchObject({
      status: 200,
      headers: { 'PAYMENT-RESPONSE': 'recovery-response' },
    });
  });
});

describe('gateway concurrency', () => {
  it('parallel retries of one payment call the provider and settle only once, including a lost first response', async () => {
    const h = await createGateway();
    const opts = options();
    const gate = deferred<typeof providerResponse>();
    h.provider.forward.mockReturnValue(gate.promise);
    const first = h.gateway.call('echo', body, 'p0', opts);
    await until(() => h.provider.forward.mock.calls.length === 1);
    const duplicate = await h.gateway.call('echo', body, 'p0', opts);
    expect(duplicate).toMatchObject({
      status: 409,
      body: { code: 'request_in_progress' },
    });
    gate.resolve(providerResponse);
    expect((await first).status).toBe(200);
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(200);
    expect(h.rows).toHaveLength(1);
    expect(h.provider.forward).toHaveBeenCalledTimes(1);
    expect(h.x402.settlePayment).toHaveBeenCalledTimes(1);
  });

  it('serializes competing idempotency admissions and bypasses the rate gate for replay', async () => {
    const h = await createGateway();
    h.config['x402.maxConcurrentPerPayer'] = 1;
    const opts = options();
    const gate = deferred<typeof providerResponse>();
    h.provider.forward.mockReturnValue(gate.promise);
    const first = h.gateway.call('echo', body, 'p0', opts);
    const competing = h.gateway.call('echo', body, 'p1', opts);
    await until(() => h.rows.length === 1);
    const duplicate = await competing;
    expect(duplicate.status).toBe(409);
    expect((await h.gateway.call('echo', body, 'p2')).status).toBe(429);
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(409);
    gate.resolve(providerResponse);
    expect((await first).status).toBe(200);
    expect((await h.gateway.call('echo', body, 'p0', opts)).status).toBe(200);
    expect(h.rows).toHaveLength(1);
    expect(h.x402.settlePayment).toHaveBeenCalledTimes(1);
  });

  it('holds unresolved settlement capacity even after auth expiry', async () => {
    const h = await createGateway();
    h.config['x402.maxConcurrentPerPayer'] = 1;
    h.ledger.getTransferProof.mockResolvedValue(null);
    await h.gateway.call('echo', body, 'p0');
    h.rows[0].authExpirationLedger = '50';
    expect((await h.gateway.call('echo', body, 'p1')).status).toBe(429);
    expect(h.provider.forward).toHaveBeenCalledTimes(1);
  });
});

it('extracts settlement hints structurally without instanceof or leaking malformed values', () => {
  expect(
    transactionHint({ transaction: 'A'.repeat(64), name: 'SettleError' }),
  ).toBe('a'.repeat(64));
  for (const value of [
    null,
    'secret',
    { transaction: 'secret' },
    {},
    { transaction: 123 },
  ])
    expect(transactionHint(value)).toBeUndefined();
});
