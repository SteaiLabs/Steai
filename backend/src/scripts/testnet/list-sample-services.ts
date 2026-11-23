import { isDeepStrictEqual } from 'node:util';

import { Keypair, StrKey } from '@stellar/stellar-sdk';

import { decimalToAtomic } from '@/utils/stellar-amount';
import { DEFAULT_IMAGE_MODELS } from '../dev/sample-provider';
import {
  apiOrigin,
  assertTestnet,
  check,
  env,
  jsonRequest,
  optionalEnv,
  parseOptions,
  safeError,
  ScriptError,
  sep10Login,
} from './live-script-utils';

const HELP = `Usage: testnet:list-sample-services --api-url https://api-steai.zenno.moe
  --provider-base-url https://217.216.35.43:4100
  [--payout-wallet G...] [--llm-payout-wallet G...] [--llm-models a,b] [--image-models a,b]
  [--only demo-echo,llm-chat,image-generation,demo-provider-outage]
  [--home-domain steai.zenno.moe] [--web-auth-domain api-steai.zenno.moe]
  [--owner-secret-env PROVIDER_PAYOUT_SECRET_KEY|PAYER_SECRET_KEY] [--dry-run]
Idempotently creates/updates and publishes the Week 4 sample services owned by the
provider account whose secret is in --owner-secret-env (default
PROVIDER_PAYOUT_SECRET_KEY) through the real API (SEP-10 login). Payouts default to
PROVIDER_PAYOUT_SECRET_KEY's address even when another account owns the services.
The provider host must already be VERIFIED for this provider. Changed ACTIVE services
are re-published (an update returns them to Draft first). No payments are made.
--dry-run logs in and prints the plan without writing. Domains default to
AUTH_STELLAR_HOME_DOMAIN / AUTH_STELLAR_WEB_AUTH_DOMAIN; the challenge must be signed
by AUTH_STELLAR_SIGNING_SECRET's public key. The AI services are paid to
--llm-payout-wallet (default PROVIDER2_PAYOUT_ADDRESS) so one payout batch can pay two
providers.`;

export const SAMPLE_SLUGS = [
  'demo-echo',
  'llm-chat',
  'image-generation',
  'demo-provider-outage',
] as const;
export type SampleSlug = (typeof SAMPLE_SLUGS)[number];

export type ServiceDefinition = {
  slug: SampleSlug;
  name: string;
  description: string;
  category: string;
  inputFormat: Record<string, unknown>;
  outputFormat: Record<string, unknown>;
  endpointUrl: string;
  price: string;
  payoutWallet: string;
  timeoutMs: number;
};

export type ExistingService = Omit<ServiceDefinition, 'slug'> & {
  id: string;
  slug: string;
  status: number;
};

export type PlannedAction =
  | { action: 'create'; slug: SampleSlug }
  | { action: 'update'; slug: SampleSlug; id: string; fields: string[] }
  | { action: 'publish'; slug: SampleSlug; id: string }
  | { action: 'unchanged'; slug: SampleSlug; id: string };

const ACTIVE = 1;
const OWNER_SECRET_ENVS = ['PROVIDER_PAYOUT_SECRET_KEY', 'PAYER_SECRET_KEY'];

export function parseListArgs(args: string[]) {
  const { options, positional } = parseOptions(
    args,
    [
      '--api-url',
      '--provider-base-url',
      '--payout-wallet',
      '--llm-payout-wallet',
      '--llm-models',
      '--image-models',
      '--only',
      '--home-domain',
      '--web-auth-domain',
      '--owner-secret-env',
    ],
    ['--dry-run', '--help'],
  );
  check(!positional.length, 'Unexpected positional argument; use --help');
  if (options['--help']) return { help: true as const };
  check(
    options['--api-url'] && options['--provider-base-url'],
    '--api-url and --provider-base-url are required; use --help',
  );
  const providerBaseUrl = providerBase(options['--provider-base-url']);
  const only = (options['--only'] ?? SAMPLE_SLUGS.join(','))
    .split(',')
    .map((slug) => slug.trim())
    .filter(Boolean);
  check(
    only.length > 0 &&
      only.every((slug) => (SAMPLE_SLUGS as readonly string[]).includes(slug)),
    `--only accepts: ${SAMPLE_SLUGS.join(', ')}`,
  );
  function models(name: string, fallback: string) {
    const ids = (options[name] ?? fallback)
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    check(
      ids.length > 0 && ids.every((m) => /^[\w.:/-]{1,100}$/.test(m)),
      'Invalid ' + name,
    );
    return ids;
  }
  const ownerSecretEnv =
    options['--owner-secret-env'] ?? 'PROVIDER_PAYOUT_SECRET_KEY';
  check(
    OWNER_SECRET_ENVS.includes(ownerSecretEnv),
    `--owner-secret-env accepts: ${OWNER_SECRET_ENVS.join(', ')}`,
  );
  for (const name of ['--payout-wallet', '--llm-payout-wallet']) {
    const wallet = options[name];
    check(
      wallet === undefined || StrKey.isValidEd25519PublicKey(wallet),
      `${name} must be a Stellar public key`,
    );
  }
  return {
    help: false as const,
    apiUrl: apiOrigin(options['--api-url']),
    providerBaseUrl,
    payoutWallet: options['--payout-wallet'],
    llmPayoutWallet: options['--llm-payout-wallet'],
    llmModels: models('--llm-models', 'gpt-5.6-luna'),
    imageModels: models('--image-models', DEFAULT_IMAGE_MODELS.join(',')),
    only: only as SampleSlug[],
    homeDomain: options['--home-domain'],
    webAuthDomain: options['--web-auth-domain'],
    ownerSecretEnv,
    dryRun: !!options['--dry-run'],
  };
}

function providerBase(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ScriptError('Invalid --provider-base-url');
  }
  check(
    ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash,
    '--provider-base-url must be an HTTP(S) URL without credentials, query or fragment',
  );
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export function sampleServices(input: {
  providerBaseUrl: string;
  payoutWallet: string;
  llmPayoutWallet: string;
  llmModels: readonly string[];
  imageModels: readonly string[];
}): ServiceDefinition[] {
  const base = input.providerBaseUrl;
  return [
    {
      slug: 'demo-echo',
      name: 'Demo Echo (Testnet)',
      description:
        'Returns your JSON input unchanged. The cheapest way to try a paid x402 call, provider earnings and USDC payouts on Stellar Testnet. No AI processing.',
      category: 'demo',
      inputFormat: {
        type: 'object',
        properties: { message: { type: 'string' } },
        example: { message: 'Hello STEAI' },
      },
      outputFormat: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          echo: { type: 'object' },
          requestId: { type: 'string' },
        },
      },
      endpointUrl: `${base}/echo`,
      price: '0.01',
      payoutWallet: input.payoutWallet,
      timeoutMs: 15_000,
    },
    {
      slug: 'llm-chat',
      name: 'LLM Chat',
      description:
        'One chat completion from a hosted OpenAI-compatible model. Send a prompt (up to 4,000 characters) and an optional system message; get the answer text and token usage. Up to 512 output tokens. A shared daily demo quota applies: when it is exhausted the call fails and you are not charged.',
      category: 'llm',
      inputFormat: {
        type: 'object',
        required: ['prompt'],
        additionalProperties: false,
        properties: {
          prompt: { type: 'string', minLength: 1, maxLength: 4000 },
          system: { type: 'string', maxLength: 2000 },
          model: {
            type: 'string',
            enum: [...input.llmModels],
            default: input.llmModels[0],
          },
          maxTokens: {
            type: 'integer',
            minimum: 1,
            maximum: 512,
            default: 256,
          },
          temperature: { type: 'number', minimum: 0, maximum: 2 },
        },
        example: {
          prompt: 'Explain the x402 payment protocol in one sentence.',
          maxTokens: 120,
        },
      },
      outputFormat: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          model: { type: 'string' },
          text: { type: 'string' },
          finishReason: { type: ['string', 'null'] },
          usage: {
            type: 'object',
            properties: {
              promptTokens: { type: ['integer', 'null'] },
              completionTokens: { type: ['integer', 'null'] },
              totalTokens: { type: ['integer', 'null'] },
            },
          },
          requestId: { type: 'string' },
        },
      },
      endpointUrl: `${base}/chat`,
      price: '0.02',
      payoutWallet: input.llmPayoutWallet,
      timeoutMs: 30_000,
    },
    {
      slug: 'image-generation',
      name: 'Image Generation (gpt-image)',
      category: 'image',
      description:
        'Generate one PNG from a prompt. Download it from the returned URL: anyone with the link can view it. Images expire after 24 hours (or earlier at the storage limit). A shared daily demo quota applies.',
      price: '0.05',
      timeoutMs: 60_000,
      payoutWallet: input.llmPayoutWallet,
      endpointUrl: base + '/generate-image',
      inputFormat: {
        type: 'object',
        required: ['prompt'],
        additionalProperties: false,
        properties: {
          prompt: { type: 'string', minLength: 1, maxLength: 4000 },
          model: {
            type: 'string',
            enum: [...input.imageModels],
            default: input.imageModels[0],
          },
          quality: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
            default: 'low',
          },
        },
        example: { prompt: 'A red circle on a white background' },
      },
      outputFormat: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          requestId: { type: 'string' },
          model: { type: 'string' },
          quality: { type: 'string' },
          image: {
            type: 'object',
            properties: {
              url: { type: 'string', format: 'uri' },
              mimeType: { type: 'string', const: 'image/png' },
              bytes: { type: 'integer' },
              width: { type: 'integer' },
              height: { type: 'integer' },
              expiresAt: { type: 'string', format: 'date-time' },
            },
          },
          usage: {
            type: 'object',
            properties: {
              inputTokens: { type: ['integer', 'null'] },
              outputTokens: { type: ['integer', 'null'] },
              totalTokens: { type: ['integer', 'null'] },
            },
          },
          latencyMs: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
    {
      slug: 'demo-provider-outage',
      name: 'Demo Provider Outage (always fails)',
      description:
        'A deliberately broken provider that always answers HTTP 503. Use it to see charge-on-success in action: the gateway returns not_charged and no USDC leaves your wallet.',
      category: 'demo',
      inputFormat: {
        type: 'object',
        example: { message: 'This call will fail and must not be charged' },
      },
      outputFormat: {
        type: 'object',
        description: 'Never returned: the provider always fails.',
      },
      endpointUrl: `${base}/fail`,
      price: '0.01',
      payoutWallet: input.payoutWallet,
      timeoutMs: 15_000,
    },
  ];
}

const COMPARED_FIELDS = [
  'name',
  'description',
  'category',
  'inputFormat',
  'outputFormat',
  'endpointUrl',
  'price',
  'payoutWallet',
  'timeoutMs',
] as const;

export function planServiceChanges(
  desired: readonly ServiceDefinition[],
  existing: readonly ExistingService[],
): PlannedAction[] {
  return desired.map((definition) => {
    const current = existing.find(
      (service) => service.slug === definition.slug,
    );
    if (!current) return { action: 'create', slug: definition.slug };
    const fields = COMPARED_FIELDS.filter((field) =>
      field === 'price'
        ? decimalToAtomic(current.price) !== decimalToAtomic(definition.price)
        : !isDeepStrictEqual(current[field], definition[field]),
    );
    if (fields.length > 0) {
      return {
        action: 'update',
        slug: definition.slug,
        id: current.id,
        fields: [...fields],
      };
    }
    return current.status === ACTIVE
      ? { action: 'unchanged', slug: definition.slug, id: current.id }
      : { action: 'publish', slug: definition.slug, id: current.id };
  });
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  const options = parseListArgs(args);
  if (options.help) {
    console.log(HELP);
    return;
  }
  assertTestnet();
  const provider = Keypair.fromSecret(env(options.ownerSecretEnv));
  const payoutWallet =
    options.payoutWallet ??
    Keypair.fromSecret(env('PROVIDER_PAYOUT_SECRET_KEY')).publicKey();
  const llmPayoutWallet =
    options.llmPayoutWallet ??
    optionalEnv('PROVIDER2_PAYOUT_ADDRESS') ??
    payoutWallet;
  const desired = sampleServices({
    providerBaseUrl: options.providerBaseUrl,
    payoutWallet,
    llmPayoutWallet,
    llmModels: options.llmModels,
    imageModels: options.imageModels,
  }).filter((service) => options.only.includes(service.slug));

  const jwt = await sep10Login({
    apiUrl: options.apiUrl,
    provider,
    serverSigningKey: Keypair.fromSecret(
      env('AUTH_STELLAR_SIGNING_SECRET'),
    ).publicKey(),
    homeDomain: options.homeDomain ?? env('AUTH_STELLAR_HOME_DOMAIN'),
    webAuthDomain: options.webAuthDomain ?? env('AUTH_STELLAR_WEB_AUTH_DOMAIN'),
  });
  async function api<T>(path: string, method = 'GET', body?: unknown) {
    const result = await jsonRequest<T>(`${options.apiUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!result.response.ok) {
      const message = (result.body as { message?: unknown })?.message;
      throw new ScriptError(
        `${method} ${path} failed: HTTP ${result.response.status}${
          typeof message === 'string' ? ` (${message.slice(0, 200)})` : ''
        }`,
      );
    }
    return result.body;
  }

  const existing: ExistingService[] = [];
  for (let page = 1; page <= 20; page++) {
    const result = await api<{
      data: ExistingService[];
      pagination: { totalPages: number };
    }>(`/v1/provider/services?limit=100&page=${page}`);
    existing.push(...result.data);
    if (page >= result.pagination.totalPages) break;
  }

  const plan = planServiceChanges(desired, existing);
  console.log(`Provider ${provider.publicKey()} on ${options.apiUrl}`);
  for (const step of plan) {
    console.log(
      `- ${step.slug}: ${step.action}${'fields' in step ? ` (${step.fields.join(', ')})` : ''}`,
    );
  }
  if (options.dryRun) {
    console.log('Dry run: no changes made.');
    return;
  }
  for (const step of plan) {
    const definition = desired.find((service) => service.slug === step.slug)!;
    let id = 'id' in step ? step.id : undefined;
    if (step.action === 'create') {
      id = (
        await api<ExistingService>('/v1/provider/services', 'POST', definition)
      ).id;
    } else if (step.action === 'update') {
      await api(`/v1/provider/services/${id}`, 'PATCH', definition);
    }
    if (step.action !== 'unchanged') {
      const published = await api<ExistingService & { totalPrice: string }>(
        `/v1/provider/services/${id}/publish`,
        'POST',
      );
      check(published.status === ACTIVE, `${step.slug} was not published`);
      console.log(
        `  ${step.slug} ACTIVE: ${published.totalPrice} USDC total (${published.price} + fee)`,
      );
    }
  }
  console.log(`Catalog: ${options.apiUrl}/v1/services`);
}

if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(safeError(error));
    process.exitCode = 1;
  });
