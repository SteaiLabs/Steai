import { createHash, randomInt, randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';

import { verifyGatewayRequest } from '@zennomi/steai-provider-kit';

/** OpenAI-compatible upstream used by the `POST /chat` sample service. */
export type SampleLlmConfig = {
  baseUrl: string;
  apiKey: string;
  /** Allowed upstream model IDs; the first one is the default. */
  models: readonly string[];
  /** Upstream calls per UTC day before `/chat` returns 503 (default 500). */
  dailyRequestLimit?: number;
  /** Concurrent upstream calls before `/chat` returns 503 (default 4). */
  maxConcurrent?: number;
  /** Upstream deadline; keep below the service timeout (default 25 s). */
  timeoutMs?: number;
  /** Test seam; defaults to global fetch. */
  fetch?: typeof fetch;
  now?: () => Date;
};

export type SampleProviderConfig = {
  gatewayPublicKey?: string;
  token?: string;
  shouldFail?: boolean;
  skipSignature?: boolean;
  videoDelayMinMs?: number;
  videoDelayMaxMs?: number;
  llm?: SampleLlmConfig;
};

export const CHAT_LIMITS = {
  promptChars: 4000,
  systemChars: 2000,
  maxTokens: 512,
  defaultMaxTokens: 256,
  upstreamResponseBytes: 256 * 1024,
} as const;

const SAMPLE_ROUTES = ['/echo', '/image', '/video', '/chat', '/fail'];

export const MOCK_VIDEOS = [
  {
    url: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4',
    title: 'Big Buck Bunny',
    durationSeconds: 10,
  },
  {
    url: 'https://test-videos.co.uk/vids/jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4',
    title: 'Jellyfish',
    durationSeconds: 10,
  },
  {
    url: 'https://test-videos.co.uk/vids/sintel/mp4/h264/360/Sintel_360_10s_1MB.mp4',
    title: 'Sintel',
    durationSeconds: 10,
  },
  {
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    title: 'Flower',
    durationSeconds: 5.055,
  },
  {
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4',
    title: 'Friday',
    durationSeconds: 6.166,
  },
  {
    url: 'https://download.samplelib.com/mp4/sample-5s.mp4',
    title: 'Sample clip',
    durationSeconds: 5.759,
  },
] as const;

export function createSampleProviderServer(
  config: SampleProviderConfig,
): Server {
  if (!config.skipSignature && !config.gatewayPublicKey) {
    throw new Error(
      'GATEWAY_SIGNING_PUBLIC_KEY or --gateway-public-key is required',
    );
  }
  const videoDelayMinMs = integerOption(
    config.videoDelayMinMs ?? 500,
    'video-delay-min-ms',
    0,
    120000,
  );
  const videoDelayMaxMs = integerOption(
    config.videoDelayMaxMs ?? 3000,
    'video-delay-max-ms',
    0,
    120000,
  );
  if (videoDelayMaxMs < videoDelayMinMs) {
    throw new Error('video-delay-max-ms must be at least video-delay-min-ms');
  }
  const chat = config.llm ? createChatHandler(config.llm) : undefined;
  const tokens = new Set<string>();
  if (config.token !== undefined) {
    tokens.add(normalizeVerificationToken(config.token));
  }

  return createServer((request, response) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      if (response.writableEnded) return;
      size += chunk.length;
      if (size > 1024 * 1024) {
        chunks.length = 0;
        return respond(response, 413, { error: 'Request body exceeds 1 MiB' });
      }
      chunks.push(chunk);
    });
    request.on('error', () => {
      respond(response, 400, { error: 'Could not read request body' });
    });
    request.on('end', () => {
      if (response.writableEnded) return;
      void handleRequest(request, response, Buffer.concat(chunks)).catch(
        (error: unknown) => {
          respond(
            response,
            error instanceof RequestError ? error.status : 500,
            {
              error: errorMessage(error),
            },
          );
        },
      );
    });
  });

  async function handleRequest(
    request: IncomingMessage,
    response: ServerResponse,
    body: Buffer,
  ): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (
      request.method === 'GET' &&
      url.pathname === '/.well-known/steai-verification.txt'
    ) {
      return tokens.size > 0
        ? respond(response, 200, [...tokens].join('\n'), 'text/plain')
        : respond(response, 404, {
            error: 'No verification tokens configured',
          });
    }
    if (url.pathname === '/__mock/verification') {
      // Reject browser form submissions to the unauthenticated local admin API.
      if (
        (request.method === 'PUT' || request.method === 'POST') &&
        request.headers['content-type']?.split(';')[0].trim().toLowerCase() !==
          'application/json'
      ) {
        throw new RequestError('Content-Type must be application/json', 415);
      }
      return handleVerification(request.method, body, response, tokens);
    }
    if (request.method !== 'POST' || !SAMPLE_ROUTES.includes(url.pathname)) {
      return respond(response, 404, { error: 'Not found' });
    }
    const { parsedBody, requestId } = readSignedRequest(
      config,
      request,
      url,
      body,
    );
    if (url.pathname === '/echo') {
      return respond(response, 200, { ok: true, echo: parsedBody, requestId });
    }
    if (url.pathname === '/fail') {
      // Demonstrates charge-on-success: the gateway must not settle this call.
      return respond(response, 503, {
        error: 'demo provider outage',
        requestId,
      });
    }
    if (!isRecord(parsedBody)) {
      throw new RequestError('Request body must be a JSON object');
    }
    if (url.pathname === '/image') {
      return handleImage(parsedBody, response, requestId);
    }
    if (url.pathname === '/chat') {
      if (!chat) {
        throw new RequestError('LLM upstream is not configured', 503);
      }
      return chat(parsedBody, response, requestId);
    }
    return handleVideo(
      parsedBody,
      response,
      requestId,
      randomInt(videoDelayMinMs, videoDelayMaxMs + 1),
    );
  }
}

function main(): void {
  const port = Number(option('--port') ?? process.env.PROVIDER_PORT ?? 4100);
  const token = option('--token') ?? process.env.STEAI_VERIFICATION_TOKEN;
  const gatewayPublicKey =
    option('--gateway-public-key') ?? process.env.GATEWAY_SIGNING_PUBLIC_KEY;

  integerOption(port, 'port', 0, 65535);
  const llm = llmConfigFromEnv(process.env);
  const skipSignature = process.argv.includes('--skip-signature');
  if (skipSignature) {
    console.warn(
      'WARNING: gateway signature verification is disabled (--skip-signature).',
    );
  }
  const server = createSampleProviderServer({
    gatewayPublicKey,
    token,
    shouldFail: process.argv.includes('--fail'),
    skipSignature,
    videoDelayMinMs: Number(option('--video-delay-min-ms') ?? 500),
    videoDelayMaxMs: Number(option('--video-delay-max-ms') ?? 3000),
    llm,
  });
  server.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    const address = server.address();
    const boundPort =
      typeof address === 'object' && address ? address.port : port;
    console.log(`Sample provider listening at http://localhost:${boundPort}`);
    console.log(
      `Services: POST /echo, /image, /video, /fail${llm ? ', /chat' : ''}`,
    );
    console.log('Set verification tokens at PUT /__mock/verification');
    console.warn(
      'Local mock only: never expose /__mock/* through a public tunnel.',
    );
  });
}

/** Reads optional LLM_* variables; returns undefined when LLM_BASE_URL is unset. */
export function llmConfigFromEnv(
  env: Record<string, string | undefined>,
): SampleLlmConfig | undefined {
  if (!env.LLM_BASE_URL) return undefined;
  if (!env.LLM_API_KEY) throw new Error('LLM_API_KEY is required');
  return {
    baseUrl: env.LLM_BASE_URL,
    apiKey: env.LLM_API_KEY,
    models: (env.LLM_MODELS ?? '')
      .split(',')
      .map((model) => model.trim())
      .filter(Boolean),
    dailyRequestLimit: env.LLM_DAILY_REQUEST_LIMIT
      ? Number(env.LLM_DAILY_REQUEST_LIMIT)
      : undefined,
  };
}

type ChatHandler = (
  input: Record<string, unknown>,
  response: ServerResponse,
  requestId: string,
) => Promise<void>;

function createChatHandler(llm: SampleLlmConfig): ChatHandler {
  let endpoint: URL;
  try {
    endpoint = new URL(
      'chat/completions',
      llm.baseUrl.endsWith('/') ? llm.baseUrl : `${llm.baseUrl}/`,
    );
  } catch {
    throw new Error('LLM base URL must be an absolute URL');
  }
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password
  ) {
    throw new Error('LLM base URL must be HTTP(S) without credentials');
  }
  if (!llm.apiKey) throw new Error('LLM API key is required');
  const models = [...new Set(llm.models)];
  if (
    models.length === 0 ||
    models.some((model) => !/^[\w.:/-]{1,100}$/.test(model))
  ) {
    throw new Error('LLM models must be a non-empty list of model IDs');
  }
  const dailyLimit = boundedConfig(llm.dailyRequestLimit, 500, 1, 100_000);
  const maxConcurrent = boundedConfig(llm.maxConcurrent, 4, 1, 64);
  const timeoutMs = boundedConfig(llm.timeoutMs, 25_000, 100, 110_000);
  const doFetch = llm.fetch ?? fetch;
  const now = llm.now ?? (() => new Date());
  let day = '';
  let used = 0;
  let inFlight = 0;

  return async (input, response, requestId) => {
    const request = chatRequest(input, models);
    const today = now().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      used = 0;
    }
    if (used >= dailyLimit) {
      throw new RequestError('Daily demo LLM quota reached', 503);
    }
    if (inFlight >= maxConcurrent) {
      throw new RequestError('Demo LLM is busy, try again later', 503);
    }
    used += 1;
    inFlight += 1;
    const startedAt = Date.now();
    try {
      const completion = await callUpstream(
        doFetch,
        endpoint,
        llm.apiKey,
        request,
        timeoutMs,
      );
      respond(response, 200, {
        ok: true,
        requestId,
        model: request.model,
        text: completion.text,
        finishReason: completion.finishReason,
        usage: completion.usage,
        latencyMs: Date.now() - startedAt,
        createdAt: new Date().toISOString(),
      });
    } finally {
      inFlight -= 1;
    }
  };
}

type ChatRequest = {
  model: string;
  prompt: string;
  system?: string;
  maxTokens: number;
  temperature?: number;
};

function chatRequest(
  input: Record<string, unknown>,
  models: readonly string[],
): ChatRequest {
  const allowed = new Set([
    'prompt',
    'system',
    'model',
    'maxTokens',
    'temperature',
  ]);
  const unknown = Object.keys(input).find((key) => !allowed.has(key));
  if (unknown) throw new RequestError(`Unknown field: ${unknown}`);
  const { prompt, system, model, temperature } = input;
  if (
    typeof prompt !== 'string' ||
    prompt.trim().length === 0 ||
    prompt.length > CHAT_LIMITS.promptChars
  ) {
    throw new RequestError(
      `prompt must be a non-empty string of at most ${CHAT_LIMITS.promptChars} characters`,
    );
  }
  if (
    system !== undefined &&
    (typeof system !== 'string' || system.length > CHAT_LIMITS.systemChars)
  ) {
    throw new RequestError(
      `system must be a string of at most ${CHAT_LIMITS.systemChars} characters`,
    );
  }
  if (
    model !== undefined &&
    (typeof model !== 'string' || !models.includes(model))
  ) {
    throw new RequestError(`model must be one of: ${models.join(', ')}`);
  }
  if (
    temperature !== undefined &&
    (typeof temperature !== 'number' ||
      !Number.isFinite(temperature) ||
      temperature < 0 ||
      temperature > 2)
  ) {
    throw new RequestError('temperature must be a number between 0 and 2');
  }
  return {
    model: typeof model === 'string' ? model : models[0],
    prompt,
    system: typeof system === 'string' ? system : undefined,
    maxTokens: integerOption(
      input.maxTokens === undefined
        ? CHAT_LIMITS.defaultMaxTokens
        : input.maxTokens,
      'maxTokens',
      1,
      CHAT_LIMITS.maxTokens,
    ),
    temperature: typeof temperature === 'number' ? temperature : undefined,
  };
}

async function callUpstream(
  doFetch: typeof fetch,
  endpoint: URL,
  apiKey: string,
  request: ChatRequest,
  timeoutMs: number,
): Promise<{
  text: string;
  finishReason: string | null;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
  };
}> {
  // Upstream details (status bodies, headers, key) are never forwarded.
  const failure = () => new RequestError('LLM upstream failed', 502);
  let raw: string;
  try {
    const upstream = await doFetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: request.model,
        messages: [
          ...(request.system
            ? [{ role: 'system', content: request.system }]
            : []),
          { role: 'user', content: request.prompt },
        ],
        max_tokens: request.maxTokens,
        ...(request.temperature === undefined
          ? {}
          : { temperature: request.temperature }),
        stream: false,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel().catch(() => undefined);
      throw failure();
    }
    raw = await upstream.text();
  } catch (error) {
    if (error instanceof RequestError) throw error;
    // DOMException is not always an Error subclass across realms.
    const name =
      typeof error === 'object' && error !== null && 'name' in error
        ? String(error.name)
        : '';
    throw name === 'TimeoutError' || name === 'AbortError'
      ? new RequestError('LLM upstream timed out', 504)
      : failure();
  }
  if (Buffer.byteLength(raw, 'utf8') > CHAT_LIMITS.upstreamResponseBytes) {
    throw failure();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw failure();
  }
  const choice =
    isRecord(parsed) && Array.isArray(parsed.choices)
      ? (parsed.choices[0] as unknown)
      : undefined;
  const message = isRecord(choice) ? choice.message : undefined;
  const text = isRecord(message) ? message.content : undefined;
  if (typeof text !== 'string' || text.trim().length === 0) throw failure();
  const usage = isRecord(parsed) && isRecord(parsed.usage) ? parsed.usage : {};
  const count = (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ? value
      : null;
  return {
    text,
    finishReason:
      isRecord(choice) && typeof choice.finish_reason === 'string'
        ? choice.finish_reason
        : null,
    usage: {
      promptTokens: count(usage.prompt_tokens),
      completionTokens: count(usage.completion_tokens),
      totalTokens: count(usage.total_tokens),
    },
  };
}

function boundedConfig(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const result = value ?? fallback;
  if (!Number.isInteger(result) || result < min || result > max) {
    throw new Error(`LLM option must be an integer between ${min} and ${max}`);
  }
  return result;
}

class RequestError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

function readSignedRequest(
  config: SampleProviderConfig,
  request: IncomingMessage,
  url: URL,
  body: Buffer,
): { parsedBody: unknown; requestId: string } {
  let requestId: string;
  if (config.skipSignature) {
    requestId = randomUUID();
  } else {
    const verification = verifyGatewayRequest({
      gatewayPublicKey: config.gatewayPublicKey,
      method: request.method,
      url,
      headers: Object.fromEntries(
        Object.entries(request.headers).map(([name, value]) => [
          name,
          Array.isArray(value) ? value[0] : value,
        ]),
      ),
      body,
    });
    if (!verification.ok) {
      throw new RequestError(
        'reason' in verification ? verification.reason : 'invalid signature',
        401,
      );
    }
    requestId = verification.requestId;
  }
  // Preserve --fail for /echo too, without interpreting its arbitrary JSON body.
  if (config.shouldFail) {
    throw new RequestError('intentional test failure', 500);
  }
  return { parsedBody: parseJson(body), requestId };
}

async function applyMockBehavior(
  input: Record<string, unknown>,
  response: ServerResponse,
  defaultDelayMs = 0,
): Promise<boolean> {
  const mock = input.mock === undefined ? {} : input.mock;
  if (!isRecord(mock)) throw new RequestError('mock must be an object');
  if (mock.fail !== undefined && typeof mock.fail !== 'boolean') {
    throw new RequestError('mock.fail must be a boolean');
  }
  const status = integerOption(
    mock.status === undefined ? 500 : mock.status,
    'mock.status',
    400,
    599,
  );
  const delayMs = integerOption(
    mock.delayMs === undefined ? defaultDelayMs : mock.delayMs,
    'mock.delayMs',
    0,
    120000,
  );
  if (delayMs > 0 && !response.destroyed) {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        response.off('close', finish);
        resolve();
      };
      const timer = setTimeout(finish, delayMs);
      response.once('close', finish);
    });
  }
  if (response.destroyed) return true;
  if (mock.fail) {
    respond(response, status, { error: 'intentional test failure' });
    return true;
  }
  return false;
}

async function handleImage(
  input: Record<string, unknown>,
  response: ServerResponse,
  requestId: string,
): Promise<void> {
  const { prompt, seed } = mediaParameters(input);
  const width = integerOption(
    input.width === undefined ? 512 : input.width,
    'width',
    64,
    2048,
  );
  const height = integerOption(
    input.height === undefined ? 512 : input.height,
    'height',
    64,
    2048,
  );
  const count = integerOption(input.n === undefined ? 1 : input.n, 'n', 1, 4);
  if (await applyMockBehavior(input, response)) return;
  const images = Array.from({ length: count }, (_, index) => {
    const imageSeed = seed === undefined ? randomUUID() : `${seed}-${index}`;
    return {
      url: `https://picsum.photos/seed/${encodeURIComponent(imageSeed)}/${width}/${height}`,
      width,
      height,
      seed: imageSeed,
    };
  });
  respond(response, 200, {
    ok: true,
    requestId,
    model: 'mock-image-v1',
    prompt,
    images,
    createdAt: new Date().toISOString(),
  });
}

async function handleVideo(
  input: Record<string, unknown>,
  response: ServerResponse,
  requestId: string,
  defaultDelayMs: number,
): Promise<void> {
  const startedAt = Date.now();
  const { prompt, seed } = mediaParameters(input);
  if (await applyMockBehavior(input, response, defaultDelayMs)) return;
  const index =
    seed === undefined
      ? randomInt(MOCK_VIDEOS.length)
      : createHash('sha256').update(seed).digest().readUInt32BE(0) %
        MOCK_VIDEOS.length;
  respond(response, 200, {
    ok: true,
    requestId,
    model: 'mock-video-v1',
    prompt,
    video: { ...MOCK_VIDEOS[index], mimeType: 'video/mp4' },
    latencyMs: Date.now() - startedAt,
    createdAt: new Date().toISOString(),
  });
}

function mediaParameters(input: Record<string, unknown>): {
  prompt: string;
  seed?: string;
} {
  const prompt = input.prompt === undefined ? 'random' : input.prompt;
  if (typeof prompt !== 'string' || prompt.length > 10000) {
    throw new RequestError(
      'prompt must be a string of at most 10000 characters',
    );
  }
  if (input.seed === undefined) return { prompt };
  const seed = input.seed;
  if (typeof seed !== 'string' || seed.length === 0 || seed.length > 256) {
    throw new RequestError('seed must be a string of 1–256 characters');
  }
  try {
    encodeURIComponent(seed);
  } catch {
    throw new RequestError('seed must contain valid Unicode');
  }
  return { prompt, seed };
}

function integerOption(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new RequestError(
      `${name} must be an integer between ${min} and ${max}`,
    );
  }
  return value;
}

function handleVerification(
  method: string,
  body: Buffer,
  response: ServerResponse,
  tokens: Set<string>,
): void {
  if (method === 'PUT' || method === 'POST') {
    const input = parseJson(body);
    if (!isRecord(input)) {
      throw new RequestError('Request body must be a JSON object');
    }
    const token = normalizeVerificationToken(input.token);
    const next = new Set(method === 'PUT' ? [] : tokens);
    next.add(token);
    if (Buffer.byteLength([...next].join('\n')) > 4 * 1024) {
      throw new RequestError('Verification tokens must fit within 4 KiB');
    }
    tokens.clear();
    next.forEach((value) => tokens.add(value));
  } else if (method === 'DELETE') {
    tokens.clear();
  } else if (method !== 'GET') {
    return respond(response, 405, { error: 'Method not allowed' });
  }
  respond(response, 200, { tokens: [...tokens] });
}

function normalizeVerificationToken(value: unknown): string {
  if (typeof value !== 'string') {
    throw new RequestError('token must be a string');
  }
  const token = value.trim().replace(/^steai-verification=/, '');
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(token)) {
    throw new RequestError(
      'token must contain 1–256 letters, digits, underscores or hyphens',
    );
  }
  return `steai-verification=${token}`;
}

function parseJson(body: Buffer): unknown {
  try {
    return body.length === 0 ? {} : JSON.parse(body.toString('utf8'));
  } catch {
    throw new RequestError('Request body must be JSON');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Invalid request';
}

function respond(
  response: ServerResponse,
  status: number,
  body: unknown,
  contentType = 'application/json',
): void {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  response.end(
    contentType === 'application/json' ? JSON.stringify(body) : String(body),
  );
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--'))
    throw new Error(`${name} requires a value`);
  return value;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
