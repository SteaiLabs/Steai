import { Keypair, Networks, WebAuth } from '@stellar/stellar-sdk';

import { main as fund, MAX_FUND_ATOMIC, parseFundArgs } from './fund-usdc';
import {
  main as list,
  parseListArgs,
  planServiceChanges,
  SAMPLE_SLUGS,
  sampleServices,
  type ExistingService,
} from './list-sample-services';
import { apiOrigin, sep10Login } from './live-script-utils';

const wallet = Keypair.random().publicKey();
const wallet2 = Keypair.random().publicKey();
const desired = sampleServices({
  providerBaseUrl: 'https://provider.example:4100',
  payoutWallet: wallet,
  llmPayoutWallet: wallet2,
  llmModels: ['model-a'],
  imageModels: ['image-a'],
});

function existing(
  slug: string,
  overrides: Partial<ExistingService> = {},
): ExistingService {
  const definition =
    desired.find((service) => service.slug === slug) ?? desired[0];
  return {
    ...definition,
    slug,
    id: `${slug}-id`,
    price: `${definition.price}00000`,
    status: 1,
    ...overrides,
  };
}

// Offline only: no API, RPC or database is touched.
describe('week 4 live scripts (offline)', () => {
  const originalEnv = process.env;
  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('prints help without configuration or network', async () => {
    process.env = {};
    const network = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Network forbidden'));
    const output = jest.spyOn(console, 'log').mockImplementation(() => {});
    await list(['--help']);
    await fund(['--help']);
    expect(output).toHaveBeenCalledTimes(2);
    expect(network).not.toHaveBeenCalled();
  });

  it('parses list options with safe defaults', () => {
    expect(
      parseListArgs([
        '--api-url',
        'https://api-steai.zenno.moe',
        '--provider-base-url',
        'https://217.216.35.43:4100/',
      ]),
    ).toMatchObject({
      apiUrl: 'https://api-steai.zenno.moe',
      providerBaseUrl: 'https://217.216.35.43:4100',
      only: [...SAMPLE_SLUGS],
      llmModels: ['gpt-5.6-luna'],
      imageModels: ['gpt-image-2.5', 'gpt-image-2'],
      ownerSecretEnv: 'PROVIDER_PAYOUT_SECRET_KEY',
      dryRun: false,
    });
    expect(
      parseListArgs([
        '--api-url',
        'http://localhost:3000',
        '--provider-base-url',
        'http://localhost:4100/base',
        '--only',
        'llm-chat',
        '--llm-models',
        'a, b',
        '--image-models',
        'image-a',
        '--dry-run',
      ]),
    ).toMatchObject({
      providerBaseUrl: 'http://localhost:4100/base',
      only: ['llm-chat'],
      llmModels: ['a', 'b'],
      imageModels: ['image-a'],
      dryRun: true,
    });
  });

  it.each([
    [['--api-url', 'https://a.example']],
    [['--api-url', 'http://a.example', '--provider-base-url', 'https://p']],
    [['--api-url', 'https://a.example/v1', '--provider-base-url', 'https://p']],
    [
      [
        '--api-url',
        'https://a.example',
        '--provider-base-url',
        'https://u:p@p.example',
      ],
    ],
    [
      [
        '--api-url',
        'https://a.example',
        '--provider-base-url',
        'https://p',
        '--only',
        'other',
      ],
    ],
    [
      [
        '--api-url',
        'https://a.example',
        '--provider-base-url',
        'https://p',
        '--payout-wallet',
        'GNOTAKEY',
      ],
    ],
    [
      [
        '--api-url',
        'https://a.example',
        '--provider-base-url',
        'https://p',
        '--owner-secret-env',
        'TREASURY_SECRET_KEY',
      ],
    ],
  ])('rejects unsafe list options %j', (args) => {
    expect(() => parseListArgs(args)).toThrow();
  });

  it('defines four bounded sample services on the provider base URL', () => {
    expect(desired.map((service) => service.slug)).toEqual([...SAMPLE_SLUGS]);
    expect(desired.map((service) => service.endpointUrl)).toEqual([
      'https://provider.example:4100/echo',
      'https://provider.example:4100/chat',
      'https://provider.example:4100/generate-image',
      'https://provider.example:4100/fail',
    ]);
    expect(desired.find((s) => s.slug === 'image-generation')).toMatchObject({
      payoutWallet: wallet2,
      price: '0.05',
      timeoutMs: 60000,
      inputFormat: {
        required: ['prompt'],
        properties: { model: { enum: ['image-a'], default: 'image-a' } },
      },
    });
    const llm = desired.find((service) => service.slug === 'llm-chat')!;
    expect(llm.payoutWallet).toBe(wallet2);
    expect(llm.timeoutMs).toBeLessThanOrEqual(30_000);
    expect(llm.inputFormat).toMatchObject({
      required: ['prompt'],
      properties: { model: { enum: ['model-a'] } },
    });
    expect(
      desired.filter((service) => service.payoutWallet === wallet),
    ).toHaveLength(2);
  });

  it('plans create, update, publish and unchanged idempotently', () => {
    expect(planServiceChanges(desired, [])).toEqual(
      SAMPLE_SLUGS.map((slug) => ({ action: 'create', slug })),
    );
    expect(
      planServiceChanges(desired, [
        existing('demo-echo'),
        existing('llm-chat', { price: '0.0500000', name: 'Old' }),
        existing('demo-provider-outage', { status: 0 }),
        existing('unrelated'),
      ]),
    ).toEqual([
      { action: 'unchanged', slug: 'demo-echo', id: 'demo-echo-id' },
      {
        action: 'update',
        slug: 'llm-chat',
        id: 'llm-chat-id',
        fields: ['name', 'price'],
      },
      { action: 'create', slug: 'image-generation' },
      {
        action: 'publish',
        slug: 'demo-provider-outage',
        id: 'demo-provider-outage-id',
      },
    ]);
    expect(
      planServiceChanges(desired, [
        existing('demo-echo', { inputFormat: {} }),
      ])[0],
    ).toMatchObject({ action: 'update', fields: ['inputFormat'] });
  });

  it('parses bounded funding options', () => {
    expect(parseFundArgs(['--to', wallet, '--amount', '1.5'])).toEqual({
      help: false,
      to: wallet,
      atomic: 15_000_000n,
    });
    expect(parseFundArgs(['--to', wallet, '--amount', '5']).atomic).toBe(
      MAX_FUND_ATOMIC,
    );
    for (const args of [
      ['--to', wallet, '--amount', '5.0000001'],
      ['--to', wallet, '--amount', '0'],
      ['--to', wallet, '--amount', '-1'],
      ['--to', wallet, '--amount', '1e2'],
      ['--to', 'SBAD', '--amount', '1'],
      ['--amount', '1'],
      ['--to', wallet],
    ]) {
      expect(() => parseFundArgs(args)).toThrow();
    }
  });

  it.each([
    ['https://api-steai.zenno.moe', 'https://api-steai.zenno.moe'],
    ['https://api-steai.zenno.moe/', 'https://api-steai.zenno.moe'],
    ['http://localhost:3000', 'http://localhost:3000'],
  ])('accepts API origin %s', (value, expected) => {
    expect(apiOrigin(value)).toBe(expected);
  });

  it.each([
    'http://api-steai.zenno.moe',
    'https://user:pass@api.example',
    'https://api.example/path',
    'https://api.example/?q=1',
    'ftp://api.example',
  ])('rejects API origin %s', (value) => {
    expect(() => apiOrigin(value)).toThrow();
  });

  describe('sep10Login', () => {
    const server = Keypair.random();
    const provider = Keypair.random();
    const homeDomain = 'steai.example';
    const webAuthDomain = 'api.steai.example';

    function fakeApi(challengeSigner = server) {
      const challenge = WebAuth.buildChallengeTx(
        challengeSigner,
        provider.publicKey(),
        homeDomain,
        300,
        Networks.TESTNET,
        webAuthDomain,
      );
      return jest
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async (input, init) => {
          const url = String(input);
          if (url.endsWith('/challenge')) {
            return Response.json({
              transaction: challenge,
              networkPassphrase: Networks.TESTNET,
            });
          }
          const { transaction } = JSON.parse(String(init?.body));
          const signers = WebAuth.verifyChallengeTxSigners(
            transaction,
            server.publicKey(),
            Networks.TESTNET,
            [provider.publicKey()],
            homeDomain,
            webAuthDomain,
          );
          return Response.json({ accessToken: `jwt-for-${signers[0]}` });
        });
    }

    const input = {
      apiUrl: 'https://api.steai.example',
      provider,
      serverSigningKey: server.publicKey(),
      homeDomain,
      webAuthDomain,
    };

    it('verifies the server challenge before signing it', async () => {
      const network = fakeApi();
      await expect(sep10Login(input)).resolves.toBe(
        `jwt-for-${provider.publicKey()}`,
      );
      expect(network).toHaveBeenCalledTimes(2);
    });

    it('refuses a challenge from an unexpected signing key', async () => {
      const network = fakeApi(Keypair.random());
      await expect(sep10Login(input)).rejects.toThrow(
        'SEP-10 challenge did not match',
      );
      expect(network).toHaveBeenCalledTimes(1);
    });

    it('refuses a challenge for another home domain', async () => {
      fakeApi();
      await expect(
        sep10Login({ ...input, homeDomain: 'other.example' }),
      ).rejects.toThrow('SEP-10 challenge did not match');
    });
  });
});
