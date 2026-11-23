import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Keypair } from '@stellar/stellar-sdk';
import { signGatewayRequest } from '@zennomi/steai-provider-kit';

import {
  CHAT_LIMITS,
  createSampleProviderServer,
  imageConfigFromEnv,
  llmConfigFromEnv,
  MOCK_VIDEOS,
  type SampleImageConfig,
  type SampleLlmConfig,
  type SampleProviderConfig,
} from './sample-provider';

const gatewayKey = Keypair.random();
const verificationPath = '/.well-known/steai-verification.txt';
const adminPath = '/__mock/verification';

describe('sample provider', () => {
  const servers: Server[] = [];
  let baseUrl: string;

  async function start(
    config: Partial<SampleProviderConfig> = {},
  ): Promise<string> {
    const server = createSampleProviderServer({
      gatewayPublicKey: gatewayKey.publicKey(),
      videoDelayMinMs: 0,
      videoDelayMaxMs: 0,
      ...config,
    });
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  function signed(path: string, body = '{}'): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...signGatewayRequest({
          secret: gatewayKey.secret(),
          method: 'POST',
          url: `${baseUrl}${path}`,
          body,
          requestId: 'test-request-id',
        }),
      },
      body,
    });
  }

  function admin(method: string, body?: unknown): Promise<Response> {
    return fetch(`${baseUrl}${adminPath}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    baseUrl = await start();
  });

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
            server.closeAllConnections();
          }),
      ),
    );
  });

  it('starts with no tokens, supports add/deduplicate/replace/clear without restarting', async () => {
    const missing = await fetch(`${baseUrl}${verificationPath}`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      error: 'No verification tokens configured',
    });
    expect(await (await admin('GET')).json()).toEqual({ tokens: [] });

    const added = await admin('PUT', { token: 'first-token' });
    expect(added.status).toBe(200);
    expect(await added.json()).toEqual({
      tokens: ['steai-verification=first-token'],
    });
    await admin('POST', { token: 'steai-verification=second-token' });
    await admin('POST', { token: 'first-token' });
    const verified = await fetch(`${baseUrl}${verificationPath}`);
    expect(verified.status).toBe(200);
    expect(verified.headers.get('content-type')).toBe('text/plain');
    expect(verified.headers.get('cache-control')).toBe('no-store');
    expect(await verified.text()).toBe(
      'steai-verification=first-token\nsteai-verification=second-token',
    );

    await admin('PUT', { token: 'replacement' });
    expect(await (await admin('GET')).json()).toEqual({
      tokens: ['steai-verification=replacement'],
    });
    expect(await (await admin('DELETE')).json()).toEqual({ tokens: [] });
    expect((await fetch(`${baseUrl}${verificationPath}`)).status).toBe(404);
  });

  it.each(['abc123', 'steai-verification=abc123'])(
    'accepts a startup token: %s',
    async (token) => {
      baseUrl = await start({ token });
      expect(await (await fetch(`${baseUrl}${verificationPath}`)).text()).toBe(
        'steai-verification=abc123',
      );
    },
  );

  it.each([
    {},
    { token: '' },
    { token: 123 },
    { token: 'a\nb' },
    { token: 'x'.repeat(257) },
    null,
  ])(
    'rejects invalid admin input without changing tokens: %j',
    async (body) => {
      await admin('PUT', { token: 'valid' });
      const response = await admin('PUT', body);
      expect(response.status).toBe(400);
      expect(await (await admin('GET')).json()).toEqual({
        tokens: ['steai-verification=valid'],
      });
    },
  );

  it('keeps the verification file within the backend 4 KiB limit', async () => {
    for (let index = 0; index < 15; index++) {
      expect(
        (await admin('POST', { token: `${index}-${'a'.repeat(250)}` })).status,
      ).toBe(200);
    }
    expect((await admin('POST', { token: 'b'.repeat(256) })).status).toBe(400);
    const content = await (await fetch(`${baseUrl}${verificationPath}`)).text();
    expect(Buffer.byteLength(content)).toBeLessThanOrEqual(4096);
    expect(content.split('\n')).toHaveLength(15);
  });

  it('rejects form submissions and unsupported methods at the local admin API', async () => {
    const response = await fetch(`${baseUrl}${adminPath}`, {
      method: 'POST',
      body: '{"token":"untrusted"}',
    });
    expect(response.status).toBe(415);
    expect((await admin('PATCH')).status).toBe(405);
    expect(await (await admin('GET')).json()).toEqual({ tokens: [] });
  });

  it.each(['/echo', '/image', '/video'])(
    'requires a signature on %s',
    async (path) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        body: '{}',
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        error: 'missing_signature_headers',
      });
    },
  );

  it('rejects a signature for a different body', async () => {
    const response = await fetch(`${baseUrl}/image`, {
      method: 'POST',
      headers: signGatewayRequest({
        secret: gatewayKey.secret(),
        method: 'POST',
        url: `${baseUrl}/image`,
        body: '{}',
        requestId: 'tampered',
      }),
      body: '{"prompt":"tampered"}',
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'invalid_signature' });
  });

  it('preserves arbitrary echo JSON and the signed query string', async () => {
    const response = await signed(
      '/echo?test=1',
      '[1,null,{"mock":{"fail":true}}]',
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      requestId: 'test-request-id',
      echo: [1, null, { mock: { fail: true } }],
    });
    expect(await (await signed('/echo', '')).json()).toMatchObject({
      echo: {},
    });
  });

  it('returns random image URLs and defaults for the unchanged payer body', async () => {
    const first = await signed('/image', '{"message":"hello"}');
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('application/json');
    const result = await first.json();
    expect(result).toMatchObject({
      ok: true,
      requestId: 'test-request-id',
      model: 'mock-image-v1',
      prompt: 'random',
      images: [{ width: 512, height: 512, seed: expect.any(String) }],
    });
    expect(new Date(result.createdAt).toISOString()).toBe(result.createdAt);
    expect(result.images[0].url).toBe(
      `https://picsum.photos/seed/${result.images[0].seed}/512/512`,
    );
    const second = await (await signed('/image')).json();
    expect(second.images[0].seed).not.toBe(result.images[0].seed);
  });

  it('returns distinct, deterministic image seeds and encodes the URL path', async () => {
    const body = JSON.stringify({
      prompt: 'cat',
      width: 64,
      height: 2048,
      n: 4,
      seed: 'cat /?&',
    });
    const first = await (await signed('/image', body)).json();
    const second = await (await signed('/image', body)).json();
    expect(first.images).toEqual(second.images);
    expect(first.images).toHaveLength(4);
    expect(
      new Set(first.images.map((image: { seed: string }) => image.seed)).size,
    ).toBe(4);
    expect(first.images[0]).toEqual({
      width: 64,
      height: 2048,
      seed: 'cat /?&-0',
      url: 'https://picsum.photos/seed/cat%20%2F%3F%26-0/64/2048',
    });
  });

  it.each([
    { n: 0 },
    { n: 5 },
    { n: 1.5 },
    { n: null },
    { width: 63 },
    { width: 2049 },
    { width: '512' },
    { height: 63 },
    { height: 2049 },
    { height: 512.5 },
  ])('rejects invalid image dimensions/count: %j', async (body) => {
    expect((await signed('/image', JSON.stringify(body))).status).toBe(400);
  });

  it.each(['/image', '/video'])(
    'validates media input and mock options on %s',
    async (path) => {
      for (const body of [
        null,
        [],
        42,
        { prompt: 42 },
        { prompt: null },
        { seed: false },
        { seed: '' },
        { seed: '\ud800' },
        { mock: null },
        { mock: [] },
        { mock: { fail: 1 } },
        { mock: { status: 200 } },
        { mock: { status: 600 } },
        { mock: { status: null } },
        { mock: { delayMs: null } },
        { mock: { delayMs: -1 } },
        { mock: { delayMs: 120001 } },
        { mock: { delayMs: '1' } },
      ]) {
        const response = await signed(path, JSON.stringify(body));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: expect.any(String) });
      }
    },
  );

  it('returns a seeded video from the pool with an overridden zero delay', async () => {
    baseUrl = await start({ videoDelayMinMs: 120000, videoDelayMaxMs: 120000 });
    const body = '{"seed":"repeatable","mock":{"delayMs":0}}';
    const response = await signed('/video', body);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({
      ok: true,
      requestId: 'test-request-id',
      prompt: 'random',
      model: 'mock-video-v1',
      latencyMs: expect.any(Number),
      video: { mimeType: 'video/mp4' },
    });
    expect(MOCK_VIDEOS).toContainEqual({
      url: result.video.url,
      title: result.video.title,
      durationSeconds: result.video.durationSeconds,
    });
    expect((await (await signed('/video', body)).json()).video).toEqual(
      result.video,
    );
    const random = await (
      await signed('/video', '{"mock":{"delayMs":0}}')
    ).json();
    expect(MOCK_VIDEOS.some((video) => video.url === random.video.url)).toBe(
      true,
    );
  });

  it('applies the configured video delay', async () => {
    baseUrl = await start({ videoDelayMinMs: 40, videoDelayMaxMs: 40 });
    const result = await (await signed('/video')).json();
    expect(result.latencyMs).toBeGreaterThanOrEqual(30);
  });

  it.each(['/image', '/video'])(
    'supports per-request failure and delay on %s',
    async (path) => {
      const started = Date.now();
      const response = await signed(
        path,
        '{"mock":{"fail":true,"delayMs":40,"status":503}}',
      );
      expect(Date.now() - started).toBeGreaterThanOrEqual(30);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: 'intentional test failure',
      });
      expect((await signed(path, '{"mock":{"fail":true}}')).status).toBe(500);
    },
  );

  it('preserves global --fail for all signed routes, not verification', async () => {
    baseUrl = await start({ shouldFail: true, token: 'valid' });
    for (const path of ['/echo', '/image', '/video']) {
      const response = await signed(path);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        error: 'intentional test failure',
      });
    }
    expect((await fetch(`${baseUrl}${verificationPath}`)).status).toBe(200);
    expect((await admin('PUT', { token: 'replacement' })).status).toBe(200);
  });

  it('allows unsigned local smoke tests only when explicitly configured', async () => {
    expect(() => createSampleProviderServer({})).toThrow('gateway-public-key');
    baseUrl = await start({ skipSignature: true, gatewayPublicKey: undefined });
    const response = await fetch(`${baseUrl}/image`, {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      requestId: expect.any(String),
    });
  });

  it.each(['/echo', '/image', '/video'])(
    'returns 400 for signed malformed JSON on %s',
    async (path) => {
      const response = await signed(path, '{');
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Request body must be JSON',
      });
    },
  );

  it('rejects oversized request bodies and unknown routes', async () => {
    const response = await signed('/image', 'a'.repeat(1024 * 1024 + 1));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      error: 'Request body exceeds 1 MiB',
    });
    expect((await signed('/unknown')).status).toBe(404);
    expect((await fetch(`${baseUrl}/image`)).status).toBe(404);
  });

  it('returns 503 from the signed demo outage route and rejects unsigned calls', async () => {
    const response = await signed('/fail', '{"anything":true}');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'demo provider outage',
      requestId: 'test-request-id',
    });
    const unsigned = await fetch(`${baseUrl}/fail`, {
      method: 'POST',
      body: '{}',
    });
    expect(unsigned.status).toBe(401);
  });

  it('returns 503 for /chat when no LLM upstream is configured', async () => {
    const response = await signed('/chat', '{"prompt":"hi"}');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'LLM upstream is not configured',
    });
  });

  describe('with a fake OpenAI-compatible upstream', () => {
    const apiKey = 'sk-test-secret-value';
    let upstreamUrl: string;
    let upstreamRequests: { auth?: string; body: Record<string, unknown> }[];
    let reply: (request: IncomingMessage) => {
      status: number;
      body: string;
      delayMs?: number;
    };

    beforeEach(async () => {
      upstreamRequests = [];
      reply = () => ({
        status: 200,
        body: JSON.stringify({
          choices: [
            {
              message: { content: 'Hello from upstream' },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
        }),
      });
      const upstream = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on('data', (chunk: Buffer) => chunks.push(chunk));
        request.on('end', () => {
          upstreamRequests.push({
            auth: request.headers.authorization,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
          });
          const { status, body, delayMs = 0 } = reply(request);
          setTimeout(() => {
            if (response.destroyed) return;
            response.writeHead(status, { 'Content-Type': 'application/json' });
            response.end(body);
          }, delayMs);
        });
      });
      servers.push(upstream);
      await new Promise<void>((resolve) =>
        upstream.listen(0, '127.0.0.1', resolve),
      );
      upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}/v1`;
    });

    function llm(overrides: Partial<SampleLlmConfig> = {}): SampleLlmConfig {
      return {
        baseUrl: upstreamUrl,
        apiKey,
        models: ['model-a', 'model-b'],
        ...overrides,
      };
    }

    describe('image generation', () => {
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAZkAAAAASUVORK5CYII=';
      let dir: string;
      let image: SampleImageConfig;
      const generate = (input: unknown = { prompt: 'red circle' }) =>
        signed('/generate-image', JSON.stringify(input));
      beforeEach(async () => {
        dir = await mkdtemp(join(tmpdir(), 'steai-images-'));
        image = {
          ...llm(),
          storageDir: dir,
          publicBaseUrl: 'https://media.example',
        };
        reply = (request) => ({
          status: request.url === '/v1/images/generations' ? 200 : 404,
          body: JSON.stringify({
            data: [{ b64_json: png }],
            usage: { input_tokens: 3, output_tokens: 4, total_tokens: 7 },
          }),
        });
      });
      afterEach(async () => {
        await rm(dir, { recursive: true, force: true });
      });
      it('delivers a generated PNG via its opaque URL, without returning base64', async () => {
        baseUrl = await start({ image });
        expect(
          (
            await fetch(baseUrl + '/generate-image', {
              method: 'POST',
              body: '{}',
            })
          ).status,
        ).toBe(401);
        const result = await generate();
        expect(result.status).toBe(200);
        const body = await result.json();
        const data = Buffer.from(png, 'base64');
        expect(body).toMatchObject({
          model: 'model-a',
          quality: 'low',
          requestId: 'test-request-id',
          image: {
            width: 1,
            height: 1,
            mimeType: 'image/png',
            bytes: data.length,
          },
          usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 },
        });
        expect(JSON.stringify(body)).not.toContain(png);
        expect(upstreamRequests).toEqual([
          {
            auth: 'Bearer ' + apiKey,
            body: {
              prompt: 'red circle',
              model: 'model-a',
              quality: 'low',
              n: 1,
              output_format: 'png',
            },
          },
        ]);
        const url = new URL(body.image.url);
        expect(url.origin).toBe('https://media.example');
        expect(url.pathname).toMatch(/^\/generated\/[A-Za-z0-9_-]{22}\.png$/);
        const fetched = await fetch(baseUrl + url.pathname);
        expect(fetched.status).toBe(200);
        expect(fetched.headers.get('x-content-type-options')).toBe('nosniff');
        expect(fetched.headers.get('content-type')).toBe('image/png');
        expect(Buffer.from(await fetched.arrayBuffer())).toEqual(data);
        expect(
          (await stat(join(dir, url.pathname.split('/').pop()))).mode & 0o777,
        ).toBe(0o600);
        expect((await fetch(baseUrl + '/generated/not-an-id.png')).status).toBe(
          404,
        );
      });
      it('rejects invalid input before calling upstream', async () => {
        baseUrl = await start({ image });
        for (const bad of [
          {},
          { prompt: ' ' },
          { prompt: 'a'.repeat(4001) },
          { prompt: 'x', model: 'other' },
          { prompt: 'x', quality: 'other' },
          { prompt: 'x', stream: true },
        ])
          expect((await generate(bad)).status).toBe(400);
        expect(upstreamRequests).toHaveLength(0);
      });
      it.each(['%%%', 'aGk=', png + ' '])(
        'rejects invalid upstream image %#',
        async (b64) => {
          reply = () => ({
            status: 200,
            body: JSON.stringify({ data: [{ b64_json: b64 }] }),
          });
          baseUrl = await start({ image });
          expect((await generate()).status).toBe(502);
          expect(await readdir(dir)).toEqual([]);
        },
      );
      it('maps a timeout to 504 and releases the concurrency slot', async () => {
        let entered: () => void;
        const called = new Promise<void>((resolve) => {
          entered = resolve;
        });
        const success = reply;
        reply = (req) => {
          entered();
          return { ...success(req), delayMs: 500 };
        };
        baseUrl = await start({
          image: {
            ...image,
            timeoutMs: 200,
            maxConcurrent: 1,
            dailyRequestLimit: 2,
          },
        });
        const pending = generate();
        await called;
        expect((await generate()).status).toBe(503);
        expect((await pending).status).toBe(504);
        reply = success;
        expect((await generate()).status).toBe(200);
        expect((await generate()).status).toBe(503);
        expect(upstreamRequests).toHaveLength(2);
      });
      it('evicts the oldest file at the byte cap and never serves expired files', async () => {
        let time = Date.UTC(2026, 1, 1);
        baseUrl = await start({
          image: {
            ...image,
            ttlMs: 10000,
            maxStoredBytes: Buffer.from(png, 'base64').length,
            now: () => new Date(time),
          },
        });
        const generateUrl = async () =>
          new URL((await (await generate()).json()).image.url).pathname;
        const first = await generateUrl();
        time += 1000;
        const second = await generateUrl();
        expect((await fetch(baseUrl + first)).status).toBe(404);
        expect((await fetch(baseUrl + second)).status).toBe(200);
        time += 10001;
        expect((await fetch(baseUrl + second)).status).toBe(404);
        const third = await generateUrl();
        expect(await readdir(dir)).toEqual([third.split('/').pop()]);
      });
      it('validates image configuration and inherits server credentials only when enabled', () => {
        expect(
          imageConfigFromEnv({ LLM_BASE_URL: 'http://example/v1' }),
        ).toBeUndefined();
        expect(() => imageConfigFromEnv({ IMAGE_STORAGE_DIR: dir })).toThrow();
        expect(
          imageConfigFromEnv(
            {
              IMAGE_STORAGE_DIR: dir,
              LLM_BASE_URL: 'https://example/v1',
              LLM_API_KEY: 'test',
            },
            4000,
          ),
        ).toMatchObject({
          storageDir: dir,
          baseUrl: 'https://example/v1',
          apiKey: 'test',
          models: ['gpt-image-2.5', 'gpt-image-2'],
          publicBaseUrl: 'http://localhost:4000',
        });
        for (const bad of [
          { models: [] },
          { maxStoredBytes: -1 },
          { ttlMs: 0 },
          { publicBaseUrl: 'file:///tmp' },
        ])
          expect(() =>
            createSampleProviderServer({
              skipSignature: true,
              image: { ...image, ...bad },
            }),
          ).toThrow();
      });
    });

    it('proxies a bounded chat completion with the configured key', async () => {
      baseUrl = await start({ llm: llm() });
      const response = await signed(
        '/chat',
        JSON.stringify({
          prompt: 'Say hi',
          system: 'Be brief',
          model: 'model-b',
          maxTokens: 32,
          temperature: 0.2,
        }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ok: true,
        requestId: 'test-request-id',
        model: 'model-b',
        text: 'Hello from upstream',
        finishReason: 'stop',
        usage: { promptTokens: 7, completionTokens: 3, totalTokens: 10 },
        latencyMs: expect.any(Number),
        createdAt: expect.any(String),
      });
      expect(upstreamRequests).toEqual([
        {
          auth: `Bearer ${apiKey}`,
          body: {
            model: 'model-b',
            messages: [
              { role: 'system', content: 'Be brief' },
              { role: 'user', content: 'Say hi' },
            ],
            max_tokens: 32,
            temperature: 0.2,
            stream: false,
          },
        },
      ]);
    });

    it('defaults to the first model and default max tokens', async () => {
      baseUrl = await start({ llm: llm() });
      expect((await signed('/chat', '{"prompt":"hi"}')).status).toBe(200);
      expect(upstreamRequests[0].body).toMatchObject({
        model: 'model-a',
        max_tokens: CHAT_LIMITS.defaultMaxTokens,
        messages: [{ role: 'user', content: 'hi' }],
      });
    });

    it.each([
      [{}, 'prompt must be a non-empty string'],
      [{ prompt: '  ' }, 'prompt must be a non-empty string'],
      [{ prompt: 'a'.repeat(CHAT_LIMITS.promptChars + 1) }, 'prompt must be'],
      [{ prompt: 'hi', system: 'a'.repeat(2001) }, 'system must be'],
      [
        { prompt: 'hi', model: 'other' },
        'model must be one of: model-a, model-b',
      ],
      [{ prompt: 'hi', maxTokens: 513 }, 'maxTokens must be an integer'],
      [{ prompt: 'hi', maxTokens: 0 }, 'maxTokens must be an integer'],
      [{ prompt: 'hi', temperature: 3 }, 'temperature must be'],
      [{ prompt: 'hi', extra: true }, 'Unknown field: extra'],
    ])(
      'rejects invalid input case %# without calling upstream',
      async (input, message) => {
        baseUrl = await start({ llm: llm() });
        const response = await signed('/chat', JSON.stringify(input));
        expect(response.status).toBe(400);
        expect((await response.json()).error).toContain(message);
        expect(upstreamRequests).toHaveLength(0);
      },
    );

    it.each([
      [{ status: 500, body: '{"error":"sk-leaked upstream detail"}' }],
      [{ status: 200, body: 'not json' }],
      [{ status: 200, body: '{"choices":[]}' }],
      [{ status: 200, body: '{"choices":[{"message":{"content":null}}]}' }],
    ])(
      'maps upstream failure %j to 502 without leaking details',
      async (result) => {
        reply = () => result;
        baseUrl = await start({ llm: llm() });
        const response = await signed('/chat', '{"prompt":"hi"}');
        expect(response.status).toBe(502);
        const text = await response.text();
        expect(JSON.parse(text)).toEqual({ error: 'LLM upstream failed' });
        expect(text).not.toContain('sk-');
      },
    );

    it('maps an upstream timeout to 504', async () => {
      reply = () => ({ status: 200, body: '{}', delayMs: 500 });
      baseUrl = await start({ llm: llm({ timeoutMs: 100 }) });
      const response = await signed('/chat', '{"prompt":"hi"}');
      expect(response.status).toBe(504);
      expect(await response.json()).toEqual({
        error: 'LLM upstream timed out',
      });
    });

    it('enforces a daily quota that resets at the next UTC day', async () => {
      let now = new Date('2026-11-19T23:59:00Z');
      baseUrl = await start({
        llm: llm({ dailyRequestLimit: 1, now: () => now }),
      });
      expect((await signed('/chat', '{"prompt":"hi"}')).status).toBe(200);
      const limited = await signed('/chat', '{"prompt":"hi"}');
      expect(limited.status).toBe(503);
      expect(await limited.json()).toEqual({
        error: 'Daily demo LLM quota reached',
      });
      now = new Date('2026-11-20T00:00:01Z');
      expect((await signed('/chat', '{"prompt":"hi"}')).status).toBe(200);
      expect(upstreamRequests).toHaveLength(2);
    });

    it('limits concurrent upstream calls', async () => {
      reply = () => ({
        status: 200,
        body: '{"choices":[{"message":{"content":"ok"}}]}',
        delayMs: 150,
      });
      baseUrl = await start({ llm: llm({ maxConcurrent: 1 }) });
      const [first, second] = await Promise.all([
        signed('/chat', '{"prompt":"one"}'),
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(signed('/chat', '{"prompt":"two"}')), 40),
        ),
      ]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(503);
      expect(upstreamRequests).toHaveLength(1);
    });

    it('validates LLM configuration before listening', () => {
      const base = { gatewayPublicKey: gatewayKey.publicKey() };
      expect(() =>
        createSampleProviderServer({
          ...base,
          llm: llm({ baseUrl: 'ftp://x' }),
        }),
      ).toThrow('HTTP(S)');
      expect(() =>
        createSampleProviderServer({
          ...base,
          llm: llm({ baseUrl: 'https://user:pass@example.com/v1' }),
        }),
      ).toThrow('without credentials');
      expect(() =>
        createSampleProviderServer({ ...base, llm: llm({ models: [] }) }),
      ).toThrow('model IDs');
      expect(() =>
        createSampleProviderServer({ ...base, llm: llm({ apiKey: '' }) }),
      ).toThrow('API key');
      expect(() =>
        createSampleProviderServer({
          ...base,
          llm: llm({ dailyRequestLimit: 0 }),
        }),
      ).toThrow('between 1 and 100000');
    });

    it('reads optional LLM settings from the environment', () => {
      expect(llmConfigFromEnv({})).toBeUndefined();
      expect(() => llmConfigFromEnv({ LLM_BASE_URL: 'https://x/v1' })).toThrow(
        'LLM_API_KEY',
      );
      expect(
        llmConfigFromEnv({
          LLM_BASE_URL: 'https://x/v1',
          LLM_API_KEY: 'k',
          LLM_MODELS: ' a , b ,',
          LLM_DAILY_REQUEST_LIMIT: '7',
        }),
      ).toEqual({
        baseUrl: 'https://x/v1',
        apiKey: 'k',
        models: ['a', 'b'],
        dailyRequestLimit: 7,
      });
    });
  });

  it('rejects invalid video delay configuration before listening', () => {
    expect(() =>
      createSampleProviderServer({ skipSignature: true, videoDelayMinMs: -1 }),
    ).toThrow('video-delay-min-ms');
    expect(() =>
      createSampleProviderServer({
        skipSignature: true,
        videoDelayMaxMs: 120001,
      }),
    ).toThrow('video-delay-max-ms');
    expect(() =>
      createSampleProviderServer({
        skipSignature: true,
        videoDelayMinMs: 100,
        videoDelayMaxMs: 0,
      }),
    ).toThrow('at least');
  });
});
