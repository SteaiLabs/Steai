import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';

import { ConfigService } from '@nestjs/config';
import { Asset, Keypair, Networks, xdr } from '@stellar/stellar-sdk';

import type { AllConfigType } from '@/config/config.type';
import { StellarNetwork } from '@/libs/stellar/config/stellar-config.type';
import { StellarService } from '@/libs/stellar/stellar.service';
import { UsdcLedgerService } from '@/libs/stellar/usdc-ledger.service';

/** Only deliberately authored messages may cross the CLI logging boundary. */
export class ScriptError extends Error {}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ScriptError(message);
}

export function env(name: string): string {
  const value = new ConfigService().get<string>(name);
  check(value, `Missing configuration: ${name}`);
  return value;
}

export function optionalEnv(name: string): string | undefined {
  return new ConfigService().get<string>(name) || undefined;
}

export function safeError(error: unknown): string {
  return error instanceof ScriptError
    ? error.message
    : 'Operation failed (private details suppressed)';
}

export function parseOptions(
  args: string[],
  values: string[],
  flags: string[],
) {
  const options: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    check(!(arg in options), 'Duplicate option');
    if (flags.includes(arg)) options[arg] = 'true';
    else {
      check(values.includes(arg), 'Unknown option');
      const value = args[++i];
      check(value && !value.startsWith('--'), 'Option requires a value');
      options[arg] = value;
    }
  }
  return { options, positional };
}

export function localAppUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ScriptError('Invalid application URL');
  }
  check(
    ['http:', 'https:'].includes(url.protocol) &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === '/',
    'Application URL must be a localhost origin without credentials',
  );
  return url.origin;
}

export function assertTestnet(): void {
  check(
    env('STELLAR_NETWORK') === 'TESTNET' &&
      env('STELLAR_NETWORK_PASSPHRASE') === Networks.TESTNET,
    'Only Stellar testnet is allowed',
  );
  check(
    (optionalEnv('X402_NETWORK') ?? 'stellar:testnet') === 'stellar:testnet',
    'Only x402 testnet is allowed',
  );
}

export function observationServices() {
  assertTestnet();
  const config = new ConfigService<AllConfigType>({
    stellar: {
      network: StellarNetwork.TESTNET,
      networkPassphrase: Networks.TESTNET,
      rpcUrl: env('STELLAR_RPC_URL'),
      explorerUrl: 'https://stellar.expert/explorer/testnet',
      usdcCode: 'USDC',
      usdcIssuer: env('STELLAR_USDC_ISSUER'),
      usdcContractId: optionalEnv('STELLAR_USDC_CONTRACT_ID'),
    },
    payout: { enabled: false },
    x402: { gatewayTreasuryAddress: optionalEnv('GATEWAY_TREASURY_ADDRESS') },
  });
  const stellar = new StellarService(config);
  check(
    stellar.usdcAsset.contractId(Networks.TESTNET) === stellar.usdcContractId,
    'USDC contract mismatch',
  );
  return { stellar, ledger: new UsdcLedgerService(stellar, config) };
}

export function trustlineKey(address: string, asset: Asset): xdr.LedgerKey {
  return xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(address).xdrAccountId(),
      asset: asset.toTrustLineXdrObject(),
    }),
  );
}

export const sleep = (ms: number) =>
  new Promise<void>((done) => setTimeout(done, ms));

export async function bounded<T>(promise: Promise<T>, ms = 90_000): Promise<T> {
  let timer: NodeJS.Timeout;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new ScriptError(
                'Operation deadline exceeded; outcome may be unknown',
              ),
            ),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}

export async function privatePath(path: string): Promise<string> {
  check(
    isAbsolute(path),
    'Private file path must be absolute and outside the repository',
  );
  const parent = await realpath(dirname(path));
  const target = resolve(parent, basename(path));
  const root = await realpath(resolve(__dirname, '../../../..'));
  const rel = relative(root, target);
  check(
    rel.startsWith('..' + '/') || isAbsolute(rel),
    'Private files must be outside the repository',
  );
  return target;
}

export async function newPrivateFile(path: string) {
  return open(await privatePath(path), 'wx', 0o600);
}

export function validateResultToken(token: string): string {
  check(
    /^[A-Za-z0-9_-]{43}$/.test(token) &&
      Buffer.from(token, 'base64url').toString('base64url') === token,
    'Result token must be canonical random 32-byte base64url',
  );
  return token;
}

export async function resultToken(
  value?: string,
  file?: string,
): Promise<string> {
  check(
    !(value && file),
    'Choose --result-token or --result-token-file, not both',
  );
  if (value) return validateResultToken(value);
  if (!file) return randomBytes(32).toString('base64url');
  const path = await privatePath(file);
  try {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      check(
        stat.isFile() &&
          (stat.mode & 0o777) === 0o600 &&
          stat.uid === process.getuid?.() &&
          stat.size <= 44,
        'Token file must be owned by this user, regular, and mode 0600',
      );
      return validateResultToken((await handle.readFile('utf8')).trim());
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const token = randomBytes(32).toString('base64url');
  const handle = await newPrivateFile(path);
  try {
    await handle.writeFile(token + '\n');
    await handle.sync();
  } finally {
    await handle.close();
  }
  return token;
}

export function transactionLink(hash: unknown): string | null {
  return typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash)
    ? `https://stellar.expert/explorer/testnet/tx/${hash}`
    : null;
}

export async function jsonRequest<T>(
  url: string,
  init: RequestInit = {},
): Promise<{ response: Response; body: T }> {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(100_000),
  });
  // Never include remote response bodies in errors/logs.
  const body = (await response.json()) as T;
  return { response, body };
}
