import { randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { link, lstat, mkdir, open, rename, unlink } from "node:fs/promises";
import { dirname, join, parse, resolve, sep } from "node:path";

/** Only these controlled messages may cross the CLI boundary. */
export class BridgeError extends Error {}

export function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

function owned(stat: Stats): boolean {
  return !process.getuid || stat.uid === process.getuid();
}

/** Reject symlinks in every component, including the parent of a new file. */
export async function ensureDirectory(
  path: string,
  create = false,
): Promise<void> {
  const absolute = resolve(path);
  let current = parse(absolute).root;
  for (const part of absolute
    .slice(current.length)
    .split(sep)
    .filter(Boolean)) {
    current = join(current, part);
    if (create) {
      try {
        await mkdir(current, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    const stat = await lstat(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new BridgeError(
        "Unsafe directory: symbolic links are not allowed.",
      );
    }
  }
}

export async function ensurePrivateHome(home: string): Promise<void> {
  await ensureDirectory(home, true);
  const stat = await lstat(home);
  if (!owned(stat) || (stat.mode & 0o777) !== 0o700) {
    throw new BridgeError("STEAI_HOME must be owned by you with mode 0700.");
  }
}

function checkFile(stat: Stats, privateFile: boolean, maxBytes: number): void {
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    !owned(stat) ||
    stat.size > maxBytes
  ) {
    throw new BridgeError(
      "Unsafe file: expected a bounded, owned regular file without links.",
    );
  }
  if (privateFile && (stat.mode & 0o777) !== 0o600) {
    throw new BridgeError("Private files must have mode 0600.");
  }
}

export async function readSafeFile(
  path: string,
  privateFile = true,
  maxBytes = 1_048_576,
): Promise<string | undefined> {
  await ensureDirectory(dirname(path));
  let before: Stats;
  try {
    before = await lstat(path);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  checkFile(before, privateFile, maxBytes);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    checkFile(stat, privateFile, maxBytes);
    if (stat.ino !== before.ino || stat.dev !== before.dev) {
      throw new BridgeError("File changed while reading; retry safely.");
    }
    // Bounded read even if another process grows the file after stat().
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > maxBytes)
      throw new BridgeError("File exceeds the size limit.");
    return buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

export async function createPrivateFile(
  path: string,
  content: string,
): Promise<void> {
  await ensureDirectory(dirname(path));
  const handle = await open(
    path,
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await handle.writeFile(content, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Caller holds a cooperative lock; comparison also detects non-cooperating edits. */
export async function atomicWriteFile(
  path: string,
  content: string,
  expected: string | undefined,
  privateFile = true,
): Promise<void> {
  const temporary = join(dirname(path), `.steai-${randomUUID()}.tmp`);
  await createPrivateFile(temporary, content);
  try {
    if ((await readSafeFile(path, privateFile)) !== expected) {
      throw new BridgeError("Configuration changed; refusing to overwrite it.");
    }
    if (expected === undefined) {
      // Publish fully synced content atomically, without replacing a racing creator.
      await link(temporary, path);
      await unlink(temporary);
    } else {
      await rename(temporary, path);
    }
    const directory = await open(
      dirname(path),
      constants.O_RDONLY | constants.O_NOFOLLOW,
    );
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } finally {
    await unlink(temporary).catch((error: unknown) => {
      if (!isMissing(error)) throw error;
    });
  }
}

/** Fail closed on contention or a stale lock; never break another process's lock. */
export async function withFileLock<T>(
  path: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    await createPrivateFile(path, "STEAI operation in progress\n");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new BridgeError(
        "Operation locked; stop other bridge processes before removing a stale lock.",
      );
    }
    throw error;
  }
  try {
    return await run();
  } finally {
    await unlink(path);
  }
}
