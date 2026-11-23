/** Server-side configuration; the first allowed model is the default. */
export type UpstreamConfig = {
  baseUrl: string;
  apiKey: string;
  models: readonly string[];
  dailyRequestLimit?: number;
  maxConcurrent?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => Date;
};

export class RequestError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export function validateBaseUrl(value: string, name: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(name + ' must be an absolute URL');
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      name + ' must be HTTP(S) without credentials, query or fragment',
    );
  }
  return url;
}

export function createUpstream(
  config: UpstreamConfig,
  defaults: {
    name: string;
    path: string;
    daily: number;
    concurrent: number;
    timeoutMs: number;
    maxBytes: number;
  },
) {
  const { name } = defaults;
  const base = validateBaseUrl(config.baseUrl, name + ' base URL');
  base.pathname = base.pathname.replace(/\/+$/, '') + '/' + defaults.path;
  if (!config.apiKey) throw new Error(name + ' API key is required');
  const models = [...new Set(config.models)];
  if (
    !models.length ||
    models.some((m) => typeof m !== 'string' || !/^[\w.:/-]{1,100}$/.test(m))
  ) {
    throw new Error(name + ' models must be a non-empty list of model IDs');
  }
  function bound(n: number, min: number, max: number) {
    if (!Number.isInteger(n) || n < min || n > max)
      throw new Error(
        name + ' option must be an integer between ' + min + ' and ' + max,
      );
    return n;
  }
  const daily = bound(config.dailyRequestLimit ?? defaults.daily, 1, 100_000);
  const concurrent = bound(config.maxConcurrent ?? defaults.concurrent, 1, 64);
  const timeout = bound(config.timeoutMs ?? defaults.timeoutMs, 100, 110_000);
  const now = config.now ?? (() => new Date());
  let day = '';
  let used = 0;
  let inFlight = 0;
  const failure = () => new RequestError(name + ' upstream failed', 502);
  return {
    models,
    failure,
    async run<T>(job: () => Promise<T>): Promise<T> {
      const today = now().toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        used = 0;
      }
      if (used >= daily)
        throw new RequestError('Daily demo ' + name + ' quota reached', 503);
      if (inFlight >= concurrent)
        throw new RequestError(
          'Demo ' + name + ' is busy, try again later',
          503,
        );
      used++;
      inFlight++;
      try {
        return await job();
      } finally {
        inFlight--;
      }
    },
    async post(body: Record<string, unknown>): Promise<unknown> {
      const controller = new AbortController();
      const signal = AbortSignal.any([
        AbortSignal.timeout(timeout),
        controller.signal,
      ]);
      try {
        const res = await (config.fetch ?? fetch)(base, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + config.apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(body),
          redirect: 'error',
          signal,
        });
        if (
          !res.ok ||
          !res.body ||
          Number(res.headers.get('content-length')) > defaults.maxBytes
        )
          throw failure();
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > defaults.maxBytes) throw failure();
          chunks.push(value);
        }
        return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
      } catch (error) {
        const kind =
          typeof error === 'object' && error !== null && 'name' in error
            ? error.name
            : '';
        if (signal.aborted || kind === 'TimeoutError' || kind === 'AbortError')
          throw new RequestError(name + ' upstream timed out', 504);
        throw failure();
      } finally {
        controller.abort();
      }
    },
  };
}
