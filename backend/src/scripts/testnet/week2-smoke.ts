import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';

import { Keypair, Networks, WebAuth, xdr } from '@stellar/stellar-sdk';
import { x402Client } from '@x402/core/client';
import {
  decodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
} from '@x402/core/http';
import { createEd25519Signer, ExactStellarScheme } from '@x402/stellar';
import { DataSource } from 'typeorm';

import type { GatewayRequestStatusResDto } from '@/api/gateway/dto/gateway-request-status.res.dto';
import {
  decodeEnvelope,
  extractTransferAuth,
  type PaymentAuth,
} from '@/infra/stellar/payment-auth';
import { atomicToDecimal, decimalToAtomic } from '@/utils/stellar-amount';
import { createSampleProviderServer } from '../dev/sample-provider';
import {
  bounded,
  check,
  env,
  jsonRequest,
  localAppUrl,
  newPrivateFile,
  observationServices,
  optionalEnv,
  parseOptions,
  safeError,
  ScriptError,
  sleep,
  transactionLink,
  trustlineKey,
} from './live-script-utils';

const HELP = `Usage: testnet:week2-smoke --report /absolute/new/report.json
  [--api-url http://localhost:3000] [--unknown-api-url http://localhost:3002]
  [--provider-port 4140] [--max-usdc 1] [--wait-seconds 420]
LIVE testnet payments, never run as a unit/integration test. Default provider port is
an unused ephemeral port; an explicitly selected port/domain must be unused.
Requires migrated local Postgres + Redis, API + background recovery worker, real OZ
Channels, configured funded payer, and two distinct funded/trusted provider wallets.
Run setup-accounts --second-provider first; load its private env file before running.
API: GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true, per-payer concurrency=3.
Optional second API: SAME DB/config, GATEWAY_SETTLE_TIMEOUT_MS=500, different port.
PAYOUT_ENABLED=false during collection keeps both destinations for one manual batch.
Report is new mode 0600, outside repo. No keys/auth/result tokens/XDR/provider bodies.
Only newly created services are edited; finally they are left Draft (PATCH {}).
No payout is submitted here. Run reconcile:run and payout:run separately in step 12.
Do not use the payer concurrently. Expected charge: five successes (+one optional
unknown recovery); price 0.01 each plus configured fee. Every signed authorization
reserves budget, including intentionally rejected ones; hard cap <=1 USDC.`;

export function parseSmokeArgs(args: string[]) {
  const { options, positional } = parseOptions(
    args,
    [
      '--report',
      '--api-url',
      '--unknown-api-url',
      '--provider-port',
      '--max-usdc',
      '--wait-seconds',
    ],
    ['--help'],
  );
  if (options['--help']) return { help: true } as const;
  check(
    !positional.length && options['--report'],
    '--report is required; use --help',
  );
  const budget = BigInt(decimalToAtomic(options['--max-usdc'] ?? '1'));
  check(
    budget > 0n && budget <= 10_000_000n,
    'Budget must be greater than zero and at most 1 USDC',
  );
  const port = Number(options['--provider-port'] ?? 0);
  const waitSeconds = Number(options['--wait-seconds'] ?? 420);
  check(
    Number.isInteger(port) && (port === 0 || (port >= 1024 && port <= 65535)),
    'Invalid provider port',
  );
  check(
    Number.isInteger(waitSeconds) && waitSeconds >= 120 && waitSeconds <= 900,
    'Wait seconds must be 120–900',
  );
  const api = localAppUrl(
    options['--api-url'] ?? optionalEnv('APP_URL') ?? 'http://localhost:3000',
  );
  const unknownApi = options['--unknown-api-url']
    ? localAppUrl(options['--unknown-api-url'])
    : undefined;
  check(
    !unknownApi || api !== unknownApi,
    'Unknown API must be a separate instance',
  );
  return {
    help: false,
    api,
    unknownApi,
    port,
    waitSeconds,
    budget,
    report: options['--report'],
  } as const;
}

type Balance = { amount: string; ledger: number };
type Service = {
  id: string;
  slug: string;
  status: number;
  payoutWallet: string;
};
type Attempt = {
  name: string;
  url: string;
  body: string;
  signature: string;
  token: string;
  key: string;
  auth: PaymentAuth;
  startLedger: number;
};
type Outcome = {
  http: number;
  requestId: string | null;
  replay: boolean;
  charged: unknown;
};
type Row = {
  request_id: string;
  service_id: string;
  status: number;
  reconciliation_status: number;
  provider_amount: string;
  fee_amount: string;
  total_amount: string;
  tx_hash: string | null;
  payout_wallet: string;
  provider_status_code: number | null;
};

export async function main(args = process.argv.slice(2)): Promise<void> {
  const options = parseSmokeArgs(args);
  if (options.help) {
    console.log(HELP);
    return;
  }
  const { stellar, ledger } = observationServices();
  check(
    env('X402_FACILITATOR_URL').replace(/\/$/, '') ===
      'https://channels.openzeppelin.com/x402/testnet',
    'Real OZ Channels testnet is required',
  );
  check(
    (optionalEnv('GATEWAY_MAX_CONCURRENT_PER_PAYER') ?? '3') === '3',
    'Concurrency configuration must be 3',
  );
  check(
    ['localhost', '127.0.0.1', '::1'].includes(env('DATABASE_HOST')),
    'Only a local database is allowed',
  );
  const payer = Keypair.fromSecret(env('PAYER_SECRET_KEY'));
  const provider = Keypair.fromSecret(env('PROVIDER_PAYOUT_SECRET_KEY'));
  const provider2 = Keypair.fromSecret(env('PROVIDER2_PAYOUT_SECRET_KEY'));
  const treasury = Keypair.fromPublicKey(
    env('GATEWAY_TREASURY_ADDRESS'),
  ).publicKey();
  const wallets = {
    payer: payer.publicKey(),
    treasury,
    provider: provider.publicKey(),
    provider2: provider2.publicKey(),
  };
  check(
    new Set(Object.values(wallets)).size === 4,
    'Payer, treasury and two payout wallets must be distinct',
  );
  const gatewayPublicKey =
    optionalEnv('GATEWAY_SIGNING_PUBLIC_KEY') ??
    Keypair.fromSecret(env('GATEWAY_SIGNING_SECRET')).publicKey();
  const report: Record<string, unknown> = {
    version: 1,
    runId: randomUUID(),
    startedAt: new Date().toISOString(),
    network: 'stellar:testnet',
    api: options.api,
    unknownApi: options.unknownApi ?? null,
    budgetUsdc: atomicToDecimal(options.budget.toString()),
    amountUnit:
      'USDC atomic units (10000000 per USDC), except fields ending Usdc',
    wallets,
    accountUrls: Object.fromEntries(
      Object.entries(wallets).map(([name, address]) => [
        name,
        stellar.explorerUrl.account(address),
      ]),
    ),
    cases: [],
    services: [],
    result: 'incomplete',
    maintenance:
      'Run reconcile:run then payout:run externally; confirm one batch with >=2 distinct destinations, then reconcile again. Legacy unresolved rows remain unresolved.',
  };
  const cases = report.cases as Record<string, unknown>[];
  const services: Service[] = [];
  const calls = new Map<string, number>();
  const absent: Attempt[] = [];
  let reserved = 0n;
  let expectedDebit = 0n;
  let confirmedCount = 0;
  let baseline: Balance;
  let jwt: string;
  let server: Server;
  let stage = 'preflight';
  let interrupted = false;
  const interrupt = () => {
    interrupted = true;
  };
  const db = new DataSource({
    type: 'postgres',
    host: env('DATABASE_HOST'),
    port: Number(env('DATABASE_PORT')),
    username: env('DATABASE_USERNAME'),
    password: env('DATABASE_PASSWORD'),
    database: env('DATABASE_NAME'),
    logging: false,
    synchronize: false,
    migrationsRun: false,
    installExtensions: false,
    connectTimeoutMS: 5000,
    poolErrorHandler: () => {},
    extra: {
      max: 1,
      statement_timeout: 5000,
      query_timeout: 6000,
      options: '-c default_transaction_read_only=on',
    },
  });
  const client = new x402Client().register(
    'stellar:testnet',
    new ExactStellarScheme(
      createEd25519Signer(env('PAYER_SECRET_KEY'), 'stellar:testnet'),
      { url: env('STELLAR_RPC_URL') },
    ),
  );
  const file = await newPrivateFile(options.report); // fail before network if unsafe/existing
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  let failure: unknown;
  try {
    await ledger.getLatestLedger();
    await db.initialize();
    const inFlight = await db.query(
      'SELECT count(*)::int AS count FROM service_request WHERE payer=$1 AND status IN (0,1,2,6,7)',
      [wallets.payer],
    );
    check(
      inFlight[0].count === 0,
      'Payer has in-flight requests; resolve them before a smoke run',
    );
    const before = await balances();
    report.balancesBefore = before;
    baseline = before.payer;
    check(
      BigInt(baseline.amount) >= options.budget,
      'Payer balance is below selected budget',
    );
    // Prove this is a fresh payout destination rather than silently reusing an old service wallet.
    const used = await db.query(
      'SELECT count(*)::int AS count FROM service WHERE payout_wallet=$1',
      [wallets.provider2],
    );
    check(
      used[0].count === 0 && BigInt(before.provider2.amount) === 0n,
      'Second payout wallet must be fresh (no services and zero USDC); use a new second-provider key',
    );

    stage = 'SEP-10 authentication';
    const challenge = await api<{
      transaction: string;
      networkPassphrase: string;
    }>(
      '/v1/auth/stellar/challenge',
      'POST',
      { address: provider.publicKey() },
      false,
    );
    check(
      challenge.networkPassphrase === Networks.TESTNET,
      'SEP-10 network mismatch',
    );
    const { tx, clientAccountID } = WebAuth.readChallengeTx(
      challenge.transaction,
      Keypair.fromSecret(env('AUTH_STELLAR_SIGNING_SECRET')).publicKey(),
      Networks.TESTNET,
      env('AUTH_STELLAR_HOME_DOMAIN'),
      env('AUTH_STELLAR_WEB_AUTH_DOMAIN'),
    );
    check(clientAccountID === provider.publicKey(), 'SEP-10 account mismatch');
    tx.sign(provider);
    const login = await api<{ accessToken: string }>(
      '/v1/auth/stellar/login',
      'POST',
      { transaction: tx.toXDR() },
      false,
    );
    check(
      typeof login.accessToken === 'string',
      'SEP-10 login did not return a token',
    );
    jwt = login.accessToken;

    stage = 'unique provider domain';
    let host = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      server = createSampleProviderServer({ gatewayPublicKey });
      server.prependListener('request', (request) => {
        if (request.method !== 'POST' || request.url !== '/image') return;
        const id = request.headers['x-steai-request-id'];
        if (typeof id === 'string') calls.set(id, (calls.get(id) ?? 0) + 1);
      });
      await new Promise<void>((done, reject) => {
        server.once('error', reject);
        server.listen(options.port, '127.0.0.1', () => {
          server.off('error', reject);
          done();
        });
      });
      const address = server.address();
      check(address && typeof address === 'object', 'Provider did not bind');
      host = `localhost:${address.port}`;
      const existing = await db.query(
        'SELECT count(*)::int AS count FROM provider_domain WHERE host=$1',
        [host],
      );
      if (!existing[0].count) break;
      await closeProvider();
      check(
        options.port === 0 && attempt < 4,
        'Provider domain already exists; choose an unused port',
      );
    }
    const domain = await api<{ id: string; verificationContent: string }>(
      '/v1/provider/domains',
      'POST',
      { host },
    );
    const configured = await jsonRequest(`http://${host}/__mock/verification`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: domain.verificationContent }),
    });
    check(
      configured.response.ok,
      'Could not initialize sample-provider verification token',
    );
    await api(`/v1/provider/domains/${domain.id}/verify`, 'POST');
    report.providerUrl = `http://${host}`;
    report.domainId = domain.id;
    for (let i = 0; i < 2; i++) {
      stage = `create service ${i + 1}`;
      const slug = `week2-${randomUUID()}-${i + 1}`;
      const service = await api<Service>('/v1/provider/services', 'POST', {
        slug,
        name: `Week 2 smoke ${i + 1}`,
        endpointUrl: `http://${host}/image`,
        price: '0.01',
        payoutWallet: i === 0 ? wallets.provider : wallets.provider2,
        timeoutMs: i === 0 ? 45_000 : 1000,
      });
      check(/^[a-f0-9-]{36}$/i.test(service.id), 'Invalid created service ID');
      services.push(service);
      report.services = services.map(({ id, slug, payoutWallet }) => ({
        id,
        slug,
        payoutWallet,
      }));
      await api(`/v1/provider/services/${service.id}/publish`, 'POST');
    }

    stage =
      'success + same-signature replay + fresh-signature idempotency + body conflict';
    const original = await prepare('success-provider1', services[0], {
      prompt: 'week2 success',
    });
    await successful(original);
    const rowsBeforeReplay = (await rows()).length;
    const hitsBeforeReplay = hitCount();
    for (const [name, attempt] of [
      ['same-signature-replay', original],
      [
        'same-key-fresh-signature',
        await prepare(
          'fresh-replay',
          services[0],
          JSON.parse(original.body),
          original,
        ),
      ],
    ] as const) {
      const before = await balance(wallets.payer);
      const result = await send(attempt);
      cases.push({ name, ...result, balanceBefore: before });
      cases[cases.length - 1].balanceAfter = await expectBalance();
      check(
        result.http === 200 && result.replay,
        'Expected authorized cached replay',
      );
      check(
        result.requestId === lastRequestId('success-provider1'),
        'Replay returned a different request',
      );
      if (attempt !== original) {
        check(
          attempt.auth.paymentHash !== original.auth.paymentHash,
          'Fresh replay reused payment identity',
        );
        absent.push(attempt);
      }
    }
    const conflict = await prepare(
      'body-conflict',
      services[0],
      { prompt: 'different body' },
      original,
    );
    const beforeConflict = await balance(wallets.payer);
    const conflictResult = await send(conflict);
    cases.push({
      name: conflict.name,
      ...conflictResult,
      balanceBefore: beforeConflict,
    });
    cases[cases.length - 1].balanceAfter = await expectBalance();
    check(conflictResult.http === 409, 'Changed body must conflict');
    absent.push(conflict);
    check(
      hitCount() === hitsBeforeReplay &&
        (await rows()).length === rowsBeforeReplay,
      'Replay/conflict invoked provider or inserted extra rows',
    );
    await expectBalance();

    stage = 'success second payout destination';
    await successful(
      await prepare('success-provider2', services[1], {
        prompt: 'week2 second provider',
      }),
    );
    for (const [name, body, http, status] of [
      [
        'provider503',
        { prompt: 'fail', mock: { fail: true, status: 503 } },
        424,
        4,
      ],
      [
        'provider-timeout',
        { prompt: 'timeout', mock: { delayMs: 5000 } },
        424,
        8,
      ],
    ] as const) {
      stage = name;
      const attempt = await prepare(name, services[1], body);
      const before = await balance(wallets.payer);
      const result = await send(attempt);
      cases.push({ name, ...result, balanceBefore: before });
      cases[cases.length - 1].balanceAfter = await expectBalance();
      check(
        result.http === http && result.charged === false,
        'Provider failure did not return expected uncharged outcome',
      );
      const row = await requestRow(result.requestId);
      check(
        row.status === status && calls.get(row.request_id) === 1,
        'Provider failure DB state/invocation count mismatch',
      );
      absent.push(attempt);
    }

    stage = 'five parallel calls';
    const parallel: Attempt[] = [];
    for (let i = 0; i < 5; i++)
      parallel.push(
        await prepare(`parallel-${i + 1}`, services[0], {
          prompt: `parallel-${i + 1}`,
          mock: { delayMs: 20_000 },
        }),
      );
    const beforeParallel = await balance(wallets.payer);
    const hitsBeforeParallel = hitCount();
    // Drain all bounded calls before cleanup, even if one transport fails.
    const completed = await Promise.allSettled(parallel.map(send));
    const responses = completed
      .filter((item) => item.status === 'fulfilled')
      .map((item) => item.value);
    cases.push({
      name: 'five-parallel',
      responses,
      balanceBefore: beforeParallel,
      transportFailures: completed.length - responses.length,
    });
    check(
      responses.length === 5,
      'Parallel transport failure; some charges may be unknown',
    );
    check(
      responses.filter((r) => r.http === 429).length === 2 &&
        responses.filter((r) => r.http === 200).length === 3,
      'Expected exactly three successes and two payer-limit 429s',
    );
    for (let i = 0; i < 5; i++) {
      if (responses[i].http === 429) absent.push(parallel[i]);
      else await settled(parallel[i], responses[i]);
    }
    check(
      hitCount() - hitsBeforeParallel === 3,
      'Rejected parallel calls reached provider',
    );
    cases[cases.length - 1].balanceAfter = await expectBalance();

    stage = 'unknown settlement recovery';
    if (options.unknownApi) {
      const attempt = await prepare(
        'unknown-recovery',
        services[0],
        { prompt: 'unknown settlement' },
        undefined,
        options.unknownApi,
      );
      const before = await balance(wallets.payer);
      const result = await send(attempt);
      cases.push({ name: attempt.name, ...result, balanceBefore: before });
      check(
        result.http === 202 && result.charged === 'unknown',
        'Expected 202; second API must use GATEWAY_SETTLE_TIMEOUT_MS=500',
      );
      const deadline = Date.now() + options.waitSeconds * 1000;
      let recovered: GatewayRequestStatusResDto;
      do {
        checkpoint();
        recovered = await api(
          `/v1/gateway/requests/${result.requestId}`,
          'GET',
          undefined,
          false,
        );
        if (recovered.charged !== 'unknown') break;
        await sleep(5000);
      } while (Date.now() < deadline);
      if (recovered!.charged === true && recovered!.status === 'settled') {
        await settled(attempt, result);
      } else {
        check(
          recovered!.charged === false && recovered!.status === 'settle_failed',
          'Background recovery did not reach a conclusive outcome before deadline',
        );
        const row = await requestRow(result.requestId);
        check(
          row.status === 5 && calls.get(row.request_id) === 1,
          'Recovery DB state/invocation mismatch',
        );
        absent.push(attempt); // still requires our independent complete absence scan below
      }
      cases[cases.length - 1].recoveredCharged = recovered!.charged;
      cases[cases.length - 1].recoveredStatus = recovered!.status;
      cases[cases.length - 1].balanceAfter = await expectBalance();
    } else
      cases.push({
        name: 'unknown-recovery',
        result: 'skipped; --unknown-api-url not supplied',
      });

    stage = 'complete post-expiry absence evidence';
    console.log(
      'Waiting for authorization expiry, then scanning complete ledger evidence.',
    );
    // Immediate balance snapshots alone cannot exclude late settlement. Wait until
    // every unused auth expires, then use the production complete paginated scanner.
    const deadline = Date.now() + options.waitSeconds * 1000;
    const expiry = Math.max(
      ...absent.map((item) => item.auth.expirationLedger),
    );
    while ((await ledger.getLatestLedger()).sequence <= expiry) {
      checkpoint();
      check(
        Date.now() < deadline,
        'Authorization expiry deadline exceeded; no absence assertion',
      );
      await sleep(5000);
    }
    const absenceEvidence: Record<string, unknown>[] = [];
    for (const attempt of absent) {
      checkpoint();
      let found = await ledger.findTransfer(
        attempt.auth,
        attempt.startLedger,
        10,
      );
      for (let retry = 0; found.outcome === 'unknown' && retry < 3; retry++) {
        await sleep(5000);
        found = await ledger.findTransfer(
          attempt.auth,
          attempt.startLedger,
          10,
        );
      }
      check(
        found.outcome === 'absent',
        'Unused authorization lacks complete absence proof (or was charged)',
      );
      absenceEvidence.push({
        name: attempt.name,
        outcome: found.outcome,
        startLedger: found.coverage.startLedger,
        expirationLedger: attempt.auth.expirationLedger,
        scannedThroughLedger: found.coverage.scannedThroughLedger,
        complete: found.coverage.complete,
      });
    }
    report.absenceEvidence = absenceEvidence;
    report.finalPayerBalance = await expectBalance();
    report.balancesAfter = await balances();
    const finalRows = await rows();
    check(
      finalRows.length === (options.unknownApi ? 8 : 7),
      'Unexpected request row count for run services',
    );
    check(
      finalRows.filter((row) => row.status === 3).length === confirmedCount,
      'Unexpected settled row count',
    );
    report.result = options.unknownApi
      ? 'passed-collection-cases'
      : 'passed-selected-cases; unknown recovery skipped';
  } catch (error) {
    failure = error;
    report.result = 'failed';
    report.failure = { stage, reason: safeError(error) };
  } finally {
    if (db.isInitialized && services.length) {
      try {
        report.rows = (await rows()).map((row) => ({
          ...row,
          explorerUrl: transactionLink(row.tx_hash),
          providerInvocations: calls.get(row.request_id) ?? 0,
        }));
      } catch {
        report.rowInspection = 'unavailable';
        failure ??= new ScriptError('Final database inspection failed');
      }
    }
    // API PATCH of just-created active services returns them to Draft; no DB writes.
    const cleanup: Record<string, unknown>[] = [];
    for (const service of services) {
      try {
        const draft = await api<Service>(
          `/v1/provider/services/${service.id}`,
          'PATCH',
          {},
        );
        check(draft.status === 0, 'Service cleanup did not leave Draft');
        cleanup.push({ id: service.id, status: 'Draft' });
      } catch {
        cleanup.push({
          id: service.id,
          status: 'FAILED; manually PATCH this service to Draft',
        });
        failure ??= new ScriptError(
          'Service Draft cleanup failed; see report IDs',
        );
        report.result = 'failed';
      }
    }
    report.cleanup = cleanup;
    report.authorizedBudgetUsdc = atomicToDecimal(reserved.toString());
    report.confirmedDebitUsdc = atomicToDecimal(expectedDebit.toString());
    report.finishedAt = new Date().toISOString();
    try {
      await closeProvider();
    } catch {
      failure ??= new ScriptError('Provider shutdown failed');
    }
    if (db.isInitialized)
      await db.destroy().catch(() => {
        failure ??= new ScriptError('Database shutdown failed');
      });
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    if (failure) {
      report.result = 'failed';
      report.failure ??= { stage, reason: safeError(failure) };
    }
    try {
      await file.writeFile(JSON.stringify(report, null, 2) + '\n');
      await file.sync();
    } finally {
      await file.close();
    }
  }
  console.log(
    `Smoke result: ${report.result}; sanitized report saved (mode 0600).`,
  );
  if (failure)
    throw new ScriptError(
      `Smoke failed during ${stage}: ${safeError(failure)}`,
    );

  function checkpoint() {
    check(!interrupted, 'Interrupted; stop new calls and clean up');
  }
  function hitCount() {
    return [...calls.values()].reduce((sum, value) => sum + value, 0);
  }
  function lastRequestId(name: string) {
    return cases.find((entry) => entry.name === name)?.requestId;
  }
  async function closeProvider() {
    if (!server?.listening) return;
    server.closeAllConnections();
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
  }
  async function api<T>(
    path: string,
    method: string,
    body?: unknown,
    auth = true,
  ): Promise<T> {
    const result = await jsonRequest<T>(`${options.api}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth && jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    check(
      result.response.ok,
      `API operation failed: HTTP ${result.response.status}`,
    );
    return result.body;
  }
  async function balance(address: string): Promise<Balance> {
    for (let retry = 0; retry < 6; retry++) {
      try {
        const latest = await ledger.getLatestLedger();
        const key = trustlineKey(address, stellar.usdcAsset);
        const result = await stellar.rpc.getLedgerEntries(key);
        const entry = result.entries.find((value) => value.key.equals(key));
        check(
          result.latestLedger >= latest.sequence &&
            entry?.val.type === 'trustline',
          'Balance unavailable or stale',
        );
        check(
          entry.val.value.flags & xdr.TrustLineFlags.authorizedFlag.value,
          'USDC trustline is not authorized',
        );
        return {
          amount: entry.val.value.balance.toString(),
          ledger: result.latestLedger,
        };
      } catch {
        if (retry === 5)
          throw new ScriptError('Fresh RPC balance unavailable after retries');
        await sleep(2000);
      }
    }
    throw new ScriptError('Balance deadline exceeded');
  }
  async function balances(): Promise<Record<keyof typeof wallets, Balance>> {
    const result = {} as Record<keyof typeof wallets, Balance>;
    for (const name of Object.keys(wallets) as (keyof typeof wallets)[])
      result[name] = await balance(wallets[name]);
    return result;
  }
  async function expectBalance(): Promise<Balance> {
    const expected = BigInt(baseline.amount) - expectedDebit;
    for (let retry = 0; retry < 8; retry++) {
      const current = await balance(wallets.payer);
      if (BigInt(current.amount) === expected) return current;
      await sleep(3000);
    }
    throw new ScriptError(
      'Payer balance delta does not match confirmed charges',
    );
  }
  async function rows(): Promise<Row[]> {
    return db.query(
      `SELECT request_id, service_id, status, reconciliation_status, provider_amount,
      fee_amount, total_amount, tx_hash, payout_wallet, provider_status_code
      FROM service_request WHERE service_id = ANY($1::uuid[]) ORDER BY created_at, id`,
      [services.map((s) => s.id)],
    );
  }
  async function requestRow(id: string | null): Promise<Row> {
    check(id, 'Missing gateway request ID');
    const matches = (await rows()).filter((row) => row.request_id === id);
    check(matches.length === 1, 'Expected exactly one request row');
    return matches[0];
  }
  async function prepare(
    name: string,
    service: Service,
    body: unknown,
    replay?: Attempt,
    base = options.api,
  ): Promise<Attempt> {
    checkpoint();
    const url = `${base}/v1/gateway/services/${service.slug}/call`;
    const required = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
    check(
      required.status === 402,
      'Expected real gateway 402 payment requirements',
    );
    const encoded = required.headers.get('PAYMENT-REQUIRED');
    await required.body?.cancel();
    check(encoded, 'Missing payment requirements header');
    const requirements = decodePaymentRequiredHeader(encoded);
    check(requirements.accepts.length === 1, 'Expected one payment option');
    const price = requirements.accepts[0];
    check(
      price.network === 'stellar:testnet' &&
        price.scheme === 'exact' &&
        price.asset === stellar.usdcContractId &&
        price.payTo === treasury,
      'Unsafe payment requirements',
    );
    check(
      /^\d+$/.test(price.amount) &&
        BigInt(price.amount) >= 100_000n &&
        BigInt(price.amount) <= 200_000n,
      'Unexpected price: expected 0.01 USDC plus at most 0.01 fee',
    );
    check(
      price.maxTimeoutSeconds > 0 && price.maxTimeoutSeconds <= 120,
      'Unexpected authorization lifetime',
    );
    const amount = BigInt(price.amount);
    check(
      reserved + amount <= options.budget,
      'Authorization budget would exceed cap; refusing to sign',
    );
    reserved += amount;
    const startLedger = (await ledger.getLatestLedger()).sequence;
    const payload = await bounded(client.createPaymentPayload(requirements));
    const transaction = payload.payload.transaction;
    check(typeof transaction === 'string', 'Invalid Stellar payment payload');
    const auth = extractTransferAuth(
      decodeEnvelope(transaction, Networks.TESTNET),
      stellar.usdcContractId,
      Networks.TESTNET,
    );
    check(
      auth.payer === wallets.payer &&
        auth.payTo === treasury &&
        auth.amount === amount.toString(),
      'Signed payment does not match budgeted requirements',
    );
    return {
      name,
      url,
      body: JSON.stringify(body),
      signature: encodePaymentSignatureHeader(payload),
      auth,
      startLedger,
      key: replay?.key ?? randomUUID(),
      token: replay?.token ?? randomBytes(32).toString('base64url'),
    };
  }
  async function send(attempt: Attempt): Promise<Outcome> {
    checkpoint();
    const { response, body } = await jsonRequest<{ charged?: unknown }>(
      attempt.url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'PAYMENT-SIGNATURE': attempt.signature,
          'Idempotency-Key': attempt.key,
          'X-Steai-Result-Token': attempt.token,
        },
        body: attempt.body,
      },
    );
    const id = response.headers.get('X-Steai-Request-Id');
    check(!id || /^[a-zA-Z0-9_-]{1,100}$/.test(id), 'Invalid request ID');
    console.log(
      `${attempt.name}: HTTP ${response.status}; requestId=${id ?? 'none'}`,
    );
    return {
      http: response.status,
      requestId: id,
      replay: response.headers.get('X-Steai-Idempotent-Replay') === 'true',
      charged:
        body.charged === true ||
        body.charged === false ||
        body.charged === 'unknown'
          ? body.charged
          : null,
    };
  }
  async function settled(attempt: Attempt, result: Outcome) {
    const row = await requestRow(result.requestId);
    check(
      row.status === 3 &&
        row.reconciliation_status === 1 &&
        row.total_amount === attempt.auth.amount &&
        BigInt(row.provider_amount) === 100_000n &&
        BigInt(row.provider_amount) + BigInt(row.fee_amount) ===
          BigInt(row.total_amount),
      'Settlement row/fee split mismatch',
    );
    check(
      calls.get(row.request_id) === 1 && transactionLink(row.tx_hash),
      'Missing settlement transaction or wrong invocation count',
    );
    const proof = await ledger.getTransferProof(row.tx_hash!, attempt.auth);
    check(proof, 'Settlement lacks matching fresh on-chain proof');
    console.log(`Confirmed: ${transactionLink(row.tx_hash)}`);
    expectedDebit += BigInt(row.total_amount);
    confirmedCount++;
  }
  async function successful(attempt: Attempt) {
    const before = await balance(wallets.payer);
    const result = await send(attempt);
    cases.push({ name: attempt.name, ...result, balanceBefore: before });
    check(result.http === 200, 'Expected synchronous paid success');
    await settled(attempt, result);
    const row = await requestRow(result.requestId);
    Object.assign(cases[cases.length - 1], {
      balanceAfter: await expectBalance(),
      explorerUrl: transactionLink(row.tx_hash),
    });
  }
}

if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(safeError(error));
    process.exitCode = 1;
  });
