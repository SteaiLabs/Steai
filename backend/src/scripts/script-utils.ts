import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { type INestApplication, type LogLevel } from '@nestjs/common';
import type { Cache } from 'cache-manager';

type RedisBackedCache = Cache & {
  store?: {
    client?: {
      quit: () => Promise<unknown>;
    };
  };
};

/** Closes the Nest app, then the Redis client the cache store keeps open. */
export async function closeScriptApp(app: INestApplication): Promise<void> {
  const cacheManager = app.get<RedisBackedCache>(CACHE_MANAGER, {
    strict: false,
  });

  try {
    await app.close();
  } finally {
    await cacheManager?.store?.client?.quit();
  }
}

const LOG_LEVELS_BY_VERBOSITY: readonly LogLevel[] = [
  'error',
  'warn',
  'log',
  'debug',
  'verbose',
];

/**
 * Nest logger levels for CLI scripts, from APP_LOG_LEVEL up to and including
 * the given level. Unknown values fall back to error/warn/log.
 */
export function getScriptLogLevel(): LogLevel[] {
  const requested = (process.env.APP_LOG_LEVEL || 'log') as LogLevel;
  const index = LOG_LEVELS_BY_VERBOSITY.indexOf(requested);
  const last = index === -1 ? LOG_LEVELS_BY_VERBOSITY.indexOf('log') : index;
  return LOG_LEVELS_BY_VERBOSITY.slice(0, last + 1);
}
