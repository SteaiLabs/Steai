import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve, win32 } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { VERSION } from "./index.js";
import {
  atomicWriteFile,
  BridgeError,
  createPrivateFile,
  ensureDirectory,
  readSafeFile,
  withFileLock,
} from "./safe-files.js";

export type ClientChoice = "print" | "claude" | "cursor" | "all";
export type ClientPaths = { claude: string; cursor: string };
export type ClientEntry = {
  command: string;
  args: string[];
  env: { STEAI_HOME: string };
};
export type CommandRuntime = {
  cliPath: string;
  execPath: string;
  distributed: boolean;
  platform?: NodeJS.Platform;
};

export function clientPaths(
  home = homedir(),
  platform: NodeJS.Platform = process.platform,
  appData = process.env.APPDATA,
): ClientPaths {
  if (platform === "win32") {
    return {
      claude: win32.join(
        appData ?? win32.join(home, "AppData", "Roaming"),
        "Claude",
        "claude_desktop_config.json",
      ),
      cursor: win32.join(home, ".cursor", "mcp.json"),
    };
  }
  return {
    claude: join(
      home,
      platform === "darwin"
        ? "Library/Application Support/Claude"
        : ".config/Claude",
      "claude_desktop_config.json",
    ),
    cursor: join(home, ".cursor", "mcp.json"),
  };
}

export function commandRuntime(cliPath: string): CommandRuntime {
  const absolute = resolve(cliPath);
  const packageRoot = resolve(dirname(absolute), "..");
  const repositoryRoot = resolve(packageRoot, "..", "..");
  const local =
    packageRoot === join(repositoryRoot, "packages", "wallet-bridge") &&
    existsSync(join(repositoryRoot, "pnpm-workspace.yaml"));
  return {
    cliPath: absolute,
    execPath: process.execPath,
    distributed: !local,
    platform: process.platform,
  };
}

export function createClientEntry(
  home: string,
  runtime: CommandRuntime,
): ClientEntry {
  if (
    !isAbsolute(home) ||
    (!runtime.distributed &&
      (!isAbsolute(runtime.execPath) || !isAbsolute(runtime.cliPath)))
  ) {
    throw new BridgeError(
      "Client configuration requires absolute local paths.",
    );
  }
  return {
    command: runtime.distributed
      ? runtime.platform === "win32"
        ? "npx.cmd"
        : "npx"
      : runtime.execPath,
    args: runtime.distributed
      ? ["-y", `@zennomi/steai-wallet-bridge@${VERSION}`, "serve"]
      : [runtime.cliPath, "serve"],
    env: { STEAI_HOME: home },
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function mergedConfig(
  text: string | undefined,
  entry: ClientEntry,
): string | undefined {
  let config: unknown = {};
  if (text !== undefined) {
    try {
      config = JSON.parse(text);
    } catch {
      throw new BridgeError(
        "Client configuration is not valid JSON; no changes made.",
      );
    }
  }
  if (
    !object(config) ||
    (config.mcpServers !== undefined && !object(config.mcpServers))
  ) {
    throw new BridgeError(
      "Client configuration must contain an object of MCP servers.",
    );
  }
  const servers = (config.mcpServers ?? {}) as Record<string, unknown>;
  if (Object.hasOwn(servers, "steai")) {
    if (isDeepStrictEqual(servers.steai, entry)) return undefined;
    throw new BridgeError(
      "A different steai client entry already exists; refusing to replace it.",
    );
  }
  return (
    JSON.stringify(
      { ...config, mcpServers: { ...servers, steai: entry } },
      null,
      2,
    ) + "\n"
  );
}

/** Only explicit callers invoke this. Never resolves or touches host paths in tests. */
export async function mergeClientConfig(
  path: string,
  entry: ClientEntry,
): Promise<{ changed: boolean; backup?: string }> {
  if (!isAbsolute(path))
    throw new BridgeError("Client configuration path must be absolute.");
  await ensureDirectory(dirname(path), true);
  return withFileLock(path + ".steai.lock", async () => {
    const original = await readSafeFile(path, false);
    const merged = mergedConfig(original, entry);
    if (merged === undefined) return { changed: false };
    let backup: string | undefined;
    if (original !== undefined) {
      backup = `${path}.steai-backup-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}`;
      await createPrivateFile(backup, original);
    }
    await atomicWriteFile(path, merged, original, false);
    return { changed: true, ...(backup ? { backup } : {}) };
  });
}

export async function configureClients(
  choice: ClientChoice,
  entry: ClientEntry,
  paths: ClientPaths,
): Promise<void> {
  if (choice === "print") return;
  // Preflight both files before mutating either. The per-file lock revalidates on write.
  const selected =
    choice === "all" ? [paths.claude, paths.cursor] : [paths[choice]];
  for (const path of selected) {
    await ensureDirectory(dirname(path), true);
    mergedConfig(await readSafeFile(path, false), entry);
  }
  for (const path of selected) await mergeClientConfig(path, entry);
}
