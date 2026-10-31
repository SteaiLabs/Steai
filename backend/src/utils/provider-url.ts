import dns from 'node:dns/promises';
import net from 'node:net';

export class ProviderUrlError extends Error {}

export type ProviderUrlOptions = {
  allowInsecureLocalhost?: boolean;
  lookup?: typeof dns.lookup;
};

export function normalizeProviderHost(value: string): string {
  const input = value.trim();
  if (!input) {
    throw new ProviderUrlError('Provider host is required');
  }

  let host = input;
  if (input.includes('://')) {
    let parsed: URL;
    try {
      parsed = new URL(input);
    } catch {
      throw new ProviderUrlError('Provider host is invalid');
    }

    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    ) {
      throw new ProviderUrlError(
        'Provider host must not contain a path or credentials',
      );
    }

    host = parsed.host;
  }

  if (host.includes('/') || host.includes('?') || host.includes('#')) {
    throw new ProviderUrlError('Provider host must not contain a path');
  }

  let parsed: URL;
  try {
    parsed = new URL(`https://${host}`);
  } catch {
    throw new ProviderUrlError('Provider host is invalid');
  }

  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new ProviderUrlError('Provider host is invalid');
  }

  return parsed.host.toLowerCase();
}

export async function assertSafeProviderUrl(
  value: string,
  options: ProviderUrlOptions = {},
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ProviderUrlError('Provider endpoint URL is invalid');
  }

  const isLocalhost = isLocalhostName(url.hostname);
  const isInsecureLocalhost =
    url.protocol === 'http:' &&
    isLocalhost &&
    options.allowInsecureLocalhost === true;

  if (url.protocol !== 'https:' && !isInsecureLocalhost) {
    throw new ProviderUrlError(
      'Provider endpoint must use HTTPS (HTTP localhost is allowed only in development)',
    );
  }

  if (url.username || url.password || url.hash) {
    throw new ProviderUrlError(
      'Provider endpoint must not contain credentials or fragments',
    );
  }

  if (isInsecureLocalhost) {
    return url;
  }

  if (isPrivateAddress(url.hostname)) {
    throw new ProviderUrlError(
      'Provider endpoint resolves to a private address',
    );
  }

  const lookup = options.lookup ?? dns.lookup;
  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new ProviderUrlError('Provider endpoint host could not be resolved');
  }

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => isPrivateAddress(address))
  ) {
    throw new ProviderUrlError(
      'Provider endpoint resolves to a private address',
    );
  }

  return url;
}

export function isPrivateAddress(value: string): boolean {
  const address = value.toLowerCase().replace(/^\[|\]$/g, '');
  const family = net.isIP(address);

  if (family === 4) {
    const octets = address.split('.').map(Number);
    const [first, second] = octets;
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 100 && second >= 64 && second <= 127) ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 0) ||
      (first === 192 && second === 168) ||
      (first === 198 && (second === 18 || second === 19)) ||
      first >= 224
    );
  }

  if (family === 6) {
    return (
      address === '::' ||
      address === '::1' ||
      address.startsWith('fc') ||
      address.startsWith('fd') ||
      address.startsWith('fe8') ||
      address.startsWith('fe9') ||
      address.startsWith('fea') ||
      address.startsWith('feb') ||
      address.startsWith('::ffff:127.') ||
      address.startsWith('::ffff:10.') ||
      address.startsWith('::ffff:192.168.')
    );
  }

  return isLocalhostName(address);
}

function isLocalhostName(value: string): boolean {
  const hostname = value.toLowerCase().replace(/\.$/, '');
  return hostname === 'localhost' || hostname === 'localhost.localdomain';
}
