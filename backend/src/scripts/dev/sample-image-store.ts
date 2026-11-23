import { randomBytes } from 'node:crypto';
import { constants, lstatSync, mkdirSync } from 'node:fs';
import {
  lstat,
  open,
  readdir,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { RequestError, validateBaseUrl } from './sample-upstream';

export type ImageStoreConfig = {
  storageDir: string;
  publicBaseUrl: string;
  ttlMs?: number;
  maxStoredBytes?: number;
  now?: () => Date;
};

const fileName = /^[A-Za-z0-9_-]{22}\.png$/;
const generatedPath = /^\/generated\/([A-Za-z0-9_-]{22}\.png)$/;

/** Single-writer, private directory for this provider instance. Only our own file names are managed. */
export function createImageStore(config: ImageStoreConfig) {
  const { storageDir } = config;
  const base = validateBaseUrl(config.publicBaseUrl, 'Image public base URL');
  const ttl = config.ttlMs ?? 86_400_000;
  const cap = config.maxStoredBytes ?? 500_000_000;
  if (![ttl, cap].every((n) => Number.isSafeInteger(n) && n > 0))
    throw new Error('Invalid image retention limits');
  if (!isAbsolute(storageDir))
    throw new Error('Image storage directory must be absolute');
  mkdirSync(storageDir, { recursive: true, mode: 0o700 });
  const dir = lstatSync(storageDir);
  if (!dir.isDirectory() || dir.mode & 0o077)
    throw new Error('Image storage requires a private directory (0700)');
  const now = config.now ?? (() => new Date());

  async function cleanup(keep?: string) {
    const files: { path: string; time: number; size: number }[] = [];
    const cutoff = now().getTime() - ttl;
    let bytes = 0;
    for (const e of await readdir(storageDir, { withFileTypes: true })) {
      if (!e.isFile()) continue;
      const path = join(storageDir, e.name);
      if (/^[A-Za-z0-9_-]{22}\.png\.tmp$/.test(e.name)) {
        await rm(path); // abandoned temp file; writes and sweeps are serialized
      } else if (fileName.test(e.name)) {
        const { size, mtimeMs } = await lstat(path);
        if (path !== keep && mtimeMs <= cutoff) await rm(path);
        else {
          bytes += size;
          if (path !== keep) files.push({ path, size, time: mtimeMs });
        }
      }
    }
    for (const file of files.sort((a, b) => a.time - b.time)) {
      if (bytes <= cap) break;
      await rm(file.path);
      bytes -= file.size;
    }
  }
  let queue = Promise.resolve();
  function serialize<T>(fn: () => Promise<T>) {
    const next = queue.then(fn);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  const sweep = () =>
    void serialize(() => cleanup()).catch(() =>
      console.error('Image storage cleanup failed'),
    );
  sweep();
  const timer = setInterval(sweep, 600_000).unref();
  return {
    close: () => clearInterval(timer),
    async save(data: Buffer) {
      if (data.length > cap)
        throw new RequestError('Image exceeds storage limit', 503);
      return serialize(async () => {
        const name = randomBytes(16).toString('base64url') + '.png';
        const path = join(storageDir, name);
        const temp = path + '.tmp';
        const date = now();
        try {
          await writeFile(temp, data, { mode: 0o600, flag: 'wx' });
          await utimes(temp, date, date);
          await rename(temp, path);
          await cleanup(path);
        } catch {
          await rm(temp, { force: true }).catch(() => undefined);
          await rm(path, { force: true }).catch(() => undefined);
          throw new RequestError('Image storage unavailable', 503);
        }
        return {
          url: base.href.replace(/\/+$/, '') + '/generated/' + name,
          expiresAt: new Date(date.getTime() + ttl).toISOString(),
        };
      });
    },
    async serve(pathname: string, response: ServerResponse) {
      const name = generatedPath.exec(pathname)?.[1];
      const missing = () => new RequestError('Not found', 404);
      if (!name) throw missing();
      const file = await open(
        join(storageDir, name),
        constants.O_RDONLY | constants.O_NOFOLLOW,
      ).catch(() => {
        throw missing();
      });
      try {
        const stat = await file.stat();
        const remaining = stat.mtimeMs + ttl - now().getTime();
        if (!stat.isFile() || remaining <= 0) throw missing();
        response.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': stat.size,
          'Cache-Control':
            'public, max-age=' +
            Math.max(0, Math.floor(remaining / 1000)) +
            ', immutable',
          'X-Content-Type-Options': 'nosniff',
        });
        await pipeline(file.createReadStream(), response);
      } finally {
        await file.close();
      }
    },
  };
}
