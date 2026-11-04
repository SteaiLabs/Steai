import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const RESULT_TOKEN_HEADER = 'X-Steai-Result-Token';

/** Clients must use a CSPRNG: canonical base64url encoding of 32 random bytes. */
export function isResultToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(value) &&
    Buffer.from(value, 'base64url').length === 32 &&
    Buffer.from(value, 'base64url').toString('base64url') === value
  );
}

export function newResultToken(): string {
  return randomBytes(32).toString('base64url');
}

export function resultTokenHash(token: string): string {
  if (!isResultToken(token))
    throw new Error('Invalid result capability format');
  return createHash('sha256').update(token).digest('hex');
}

export function hasResultCapability(
  hash: string | null | undefined,
  token?: string,
): boolean {
  return (
    !!hash &&
    /^[a-f0-9]{64}$/.test(hash) &&
    isResultToken(token) &&
    timingSafeEqual(
      Buffer.from(hash, 'hex'),
      Buffer.from(resultTokenHash(token), 'hex'),
    )
  );
}
