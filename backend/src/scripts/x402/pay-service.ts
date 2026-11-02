import {
  decodePaymentResponseHeader,
  wrapFetchWithPaymentFromConfig,
} from '@x402/fetch';
import { createEd25519Signer, ExactStellarScheme } from '@x402/stellar';

const slug = process.argv[2];
if (!slug) {
  throw new Error(
    'Usage: pnpm exec ts-node src/scripts/x402/pay-service.ts <slug> [json-body]',
  );
}

const requestBody = parseRequestBody(process.argv[3]);

const gatewayUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);
const network = 'stellar:testnet' as const;
const payerSecret = required('PAYER_SECRET_KEY');
const signer = createEd25519Signer(payerSecret, network);
const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [
    {
      network,
      client: new ExactStellarScheme(signer),
    },
  ],
});

async function main(): Promise<void> {
  const catalogResponse = await fetch(
    `${gatewayUrl}/v1/services/${encodeURIComponent(slug)}`,
  );
  if (!catalogResponse.ok) {
    throw new Error(`Catalog lookup failed: HTTP ${catalogResponse.status}`);
  }
  const service = (await catalogResponse.json()) as { callUrl?: string };
  const callUrl =
    service.callUrl ??
    `${gatewayUrl}/v1/gateway/services/${encodeURIComponent(slug)}/call`;

  const response = await fetchWithPayment(callUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });
  const responseText = await response.text();

  console.log(`HTTP ${response.status}`);
  console.log(responseText);
  const paymentResponse = response.headers.get('PAYMENT-RESPONSE');
  if (paymentResponse) {
    const settlement = decodePaymentResponseHeader(paymentResponse);
    console.log(
      `Settlement transaction: ${settlement.transaction ?? 'unknown'}`,
    );
    if (settlement.transaction) {
      console.log(
        `Stellar Expert: https://stellar.expert/explorer/testnet/tx/${settlement.transaction}`,
      );
    }
  }
}

function parseRequestBody(value: string | undefined): string {
  if (value === undefined) {
    return JSON.stringify({ message: 'hello from the x402 payer script' });
  }
  try {
    return JSON.stringify(JSON.parse(value));
  } catch {
    throw new Error(
      'Invalid json-body: provide valid JSON, e.g. \'{"prompt":"a cat"}\'',
    );
  }
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
