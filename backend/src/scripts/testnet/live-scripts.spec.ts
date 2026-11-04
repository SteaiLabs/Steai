import { chmod, mkdtemp, readFile, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { parsePayArgs, main as pay } from '../x402/pay-service';
import {
  assertTestnet,
  localAppUrl,
  newPrivateFile,
  privatePath,
  resultToken,
  safeError,
  ScriptError,
  transactionLink,
  validateResultToken,
} from './live-script-utils';
import { parseSetupArgs, main as setup } from './setup-accounts';
import { parseSmokeArgs, main as smoke } from './week2-smoke';

// Unit-only parsing/guard coverage. Never boot an app, DB, provider or RPC.
describe('live script offline safety', () => {
  const originalEnv = process.env;
  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('imports and runs all help commands without configuration or network', async () => {
    process.env = {};
    const network = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Network forbidden'));
    const output = jest.spyOn(console, 'log').mockImplementation(() => {});
    await pay(['--help']);
    await setup(['--help']);
    await smoke(['--help']);
    expect(output).toHaveBeenCalledTimes(3);
    expect(network).not.toHaveBeenCalled();
  });

  it('preserves positional payer usage and accepts named replay options', () => {
    expect(parsePayArgs(['echo'])).toMatchObject({
      slug: 'echo',
      body: '{"message":"hello from the x402 payer script"}',
    });
    expect(
      parsePayArgs(['echo', '{"x":1}', '--idempotency-key', 'key']),
    ).toMatchObject({ body: '{"x":1}', key: 'key' });
    expect(() => parsePayArgs(['echo', 'private invalid body'])).toThrow(
      'Invalid json-body',
    );
    expect(() => parsePayArgs(['echo', '--idempotency-key', 'a\nb'])).toThrow();
    expect(() => parsePayArgs(['echo', '--idempotency-key=secret'])).toThrow(
      'Unknown option',
    );
    expect(() => parsePayArgs(['echo', '--idempotency-key'])).toThrow();
    expect(() =>
      parsePayArgs(['echo', '--show-result', '--show-result']),
    ).toThrow('Duplicate');
  });

  it('setup only generates a second provider on explicit opt-in', () => {
    expect(parseSetupArgs([])).toMatchObject({ secondProvider: false });
    expect(
      parseSetupArgs(['--second-provider', '--secrets-file', '/tmp/new.env']),
    ).toMatchObject({ secondProvider: true, file: '/tmp/new.env' });
    expect(() => parseSetupArgs(['--arbitrary'])).toThrow();
  });

  it.each([
    'https://example.com',
    'file:///tmp/test',
    'http://localhost.evil.test',
    'http://user:secret@localhost:3000',
    'http://localhost:3000/path',
    'http://localhost:3000/?token=secret',
  ])('rejects unsafe app URL %s', (url) => {
    expect(() => localAppUrl(url)).toThrow();
  });

  it('accepts only loopback origins and testnet config', () => {
    expect(localAppUrl('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(localAppUrl('http://127.0.0.1:3002')).toBe('http://127.0.0.1:3002');
    process.env = {
      STELLAR_NETWORK: 'PUBLIC',
      STELLAR_NETWORK_PASSPHRASE: 'wrong',
    };
    expect(assertTestnet).toThrow('testnet');
  });

  it('caps signed budget, validates bounded waits, and keeps unknown API separate', () => {
    const args = [
      '--report',
      '/tmp/report.json',
      '--api-url',
      'http://localhost:3000',
    ];
    expect(parseSmokeArgs(args)).toMatchObject({
      budget: 10_000_000n,
      port: 0,
      waitSeconds: 420,
    });
    for (const cap of ['0', '-1', '1.0000001', 'NaN'])
      expect(() => parseSmokeArgs([...args, '--max-usdc', cap])).toThrow();
    expect(() =>
      parseSmokeArgs([...args, '--wait-seconds', '99999']),
    ).toThrow();
    expect(() =>
      parseSmokeArgs([...args, '--unknown-api-url', 'http://localhost:3000']),
    ).toThrow();
    expect(() =>
      parseSmokeArgs(['--api-url', 'http://localhost:3000']),
    ).toThrow();
  });

  it('suppresses raw transport errors and rejects untrusted transaction links', () => {
    expect(safeError(new Error('private token/headers/body'))).not.toContain(
      'token/headers',
    );
    expect(safeError(new ScriptError('Static safe reason'))).toBe(
      'Static safe reason',
    );
    expect(transactionLink('secret')).toBeNull();
    expect(transactionLink('a'.repeat(64))).toContain('/testnet/tx/');
  });

  it('retains independent tokens in private exclusive files, never follows symlinks', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'steai-script-unit-'));
    try {
      const path = join(dir, 'result-token');
      const token = await resultToken(undefined, path);
      expect(validateResultToken(token)).toBe(token);
      expect((await stat(path)).mode & 0o777).toBe(0o600);
      expect(await resultToken(undefined, path)).toBe(token);
      expect((await readFile(path, 'utf8')).trim()).toBe(token);
      expect(await resultToken()).not.toBe(token);
      await expect(resultToken(token, path)).rejects.toThrow('not both');
      await expect(newPrivateFile(path)).rejects.toThrow();
      const link = join(dir, 'symlink');
      await symlink(path, link);
      await expect(resultToken(undefined, link)).rejects.toThrow();
      await chmod(path, 0o644);
      await expect(resultToken(undefined, path)).rejects.toThrow('0600');
      await expect(
        privatePath(resolve('src/scripts/new-report.json')),
      ).rejects.toThrow('outside');
      await expect(privatePath('relative.json')).rejects.toThrow('absolute');
      expect(() => validateResultToken('a'.repeat(43))).toThrow(); // noncanonical trailing bits
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
