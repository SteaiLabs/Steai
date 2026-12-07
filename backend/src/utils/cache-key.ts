import { format } from 'node:util';

/** Redis cache key templates; `%s` is filled in by {@link createCacheKey}. */
export enum CacheKey {
  /** Revoked session id. */
  SESSION_BLACKLIST = 'auth:session-blacklist:%s',
  /** Hash of an issued SEP-10 challenge, consumed once on login. */
  STELLAR_CHALLENGE = 'auth:stellar-challenge:%s',
  /** Cached readiness of a Stellar account (G... address). */
  STELLAR_ACCOUNT_STATUS = 'stellar:account-status:%s',
}

export function createCacheKey(key: CacheKey, ...args: string[]): string {
  return format(key, ...args);
}
