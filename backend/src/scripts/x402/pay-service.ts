import {
  decodePaymentResponseHeader,
  wrapFetchWithPaymentFromConfig,
} from '@x402/fetch';
import { createEd25519Signer, ExactStellarScheme } from '@x402/stellar';

import {
  assertTestnet,
  bounded,
  check,
  env,
  observationServices,
  optionalEnv,
  parseOptions,
  resultToken,
  safeError,
  ScriptError,
  transactionLink,
} from '../testnet/live-script-utils';

const HELP = `Usage: x402:pay <slug> [json-body] [--idempotency-key KEY]
  [--result-token TOKEN | --result-token-file /absolute/private/path] [--show-result]
Token files are created mode 0600 outside the repository, or securely reused.
Retain the same token, idempotency key and body for safe replay. Tokens are never printed.
Without a token/file, a random capability is kept only for this process.
--show-result prints successful provider JSON (which may contain your input).`;

export function parsePayArgs(args: string[]) {
  const { options, positional } = parseOptions(
    args,
    ['--idempotency-key', '--result-token', '--result-token-file'],
    ['--help', '--show-result'],
  );
  if (options['--help']) return { help: true } as const;
  check(
    positional.length >= 1 && positional.length <= 2,
    'Expected slug and optional json-body; use --help',
  );
  const key = options['--idempotency-key'];
  check(
    !key || /^[\x21-\x7e]{1,100}$/.test(key),
    'Idempotency key must be 1–100 printable non-space characters',
  );
  let body: string;
  try {
    body = JSON.stringify(
      JSON.parse(
        positional[1] ?? '{"message":"hello from the x402 payer script"}',
      ),
    );
  } catch {
    throw new ScriptError('Invalid json-body');
  }
  return {
    help: false,
    slug: positional[0],
    body,
    key,
    token: options['--result-token'],
    tokenFile: options['--result-token-file'],
    showResult: !!options['--show-result'],
  } as const;
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  const options = parsePayArgs(args);
  if (options.help) {
    console.log(HELP);
    return;
  }
  assertTestnet();
  const token = await resultToken(options.token, options.tokenFile);
  const gateway = new URL(optionalEnv('APP_URL') ?? 'http://localhost:3000');
  check(
    ['http:', 'https:'].includes(gateway.protocol) &&
      !gateway.username &&
      !gateway.password,
    'Invalid APP_URL',
  );
  const catalog = await fetch(
    `${gateway.origin}/v1/services/${encodeURIComponent(options.slug)}`,
    {
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    },
  );
  check(catalog.ok, `Catalog lookup failed: HTTP ${catalog.status}`);
  const service = (await catalog.json()) as { callUrl?: string };
  const callUrl = new URL(
    service.callUrl ??
      `/v1/gateway/services/${encodeURIComponent(options.slug)}/call`,
    gateway,
  );
  check(
    callUrl.origin === gateway.origin,
    'Catalog call URL must use the configured APP_URL origin',
  );
  await observationServices().ledger.getLatestLedger();
  const signer = createEd25519Signer(
    env('PAYER_SECRET_KEY'),
    'stellar:testnet',
  );
  const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
    schemes: [
      {
        network: 'stellar:testnet',
        client: new ExactStellarScheme(signer, { url: env('STELLAR_RPC_URL') }),
      },
    ],
  });
  const response = await bounded(
    fetchWithPayment(callUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(120_000),
      headers: {
        'Content-Type': 'application/json',
        'X-Steai-Result-Token': token,
        ...(options.key ? { 'Idempotency-Key': options.key } : {}),
      },
      body: options.body,
    }),
    125_000,
  );
  console.log(`HTTP ${response.status}`);
  const requestId = response.headers.get('X-Steai-Request-Id');
  if (requestId && /^[a-zA-Z0-9_-]{1,100}$/.test(requestId))
    console.log(`Request ID: ${requestId}`);
  console.log(
    `Outcome: ${response.status === 202 ? 'pending / charge unknown' : response.ok ? 'success' : 'not successful; inspect request status'}`,
  );
  const encoded = response.headers.get('PAYMENT-RESPONSE');
  if (encoded) {
    const link = transactionLink(
      decodePaymentResponseHeader(encoded).transaction,
    );
    if (link) console.log(`Stellar Expert: ${link}`);
  }
  if (options.showResult && response.status === 200)
    console.log(JSON.stringify(await response.json(), null, 2));
  if (!response.ok) process.exitCode = 1;
}

if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(safeError(error));
    process.exitCode = 1;
  });
