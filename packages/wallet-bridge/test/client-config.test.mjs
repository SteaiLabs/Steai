import assert from "node:assert/strict";
import {
  lstat,
  mkdtemp,
  readFile,
  realpath,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  clientPaths,
  commandRuntime,
  configureClients,
  createClientEntry,
  mergeClientConfig,
} from "../dist/client-config.js";

async function temp(t) {
  const path = await mkdtemp(
    join(await realpath(tmpdir()), "steai-c2-client-"),
  );
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
const runtime = {
  distributed: false,
  cliPath: "/repo/packages/wallet-bridge/dist/cli.js",
  execPath: process.execPath,
};
const entry = createClientEntry("/private/wallet", runtime);

test("local config uses absolute node/CLI paths; distributed npx is version pinned", () => {
  assert.deepEqual(entry, {
    command: process.execPath,
    args: [runtime.cliPath, "serve"],
    env: { STEAI_HOME: "/private/wallet" },
  });
  const published = createClientEntry("/private/wallet", {
    ...runtime,
    distributed: true,
  });
  assert.equal(published.command, "npx");
  assert.deepEqual(published.args, [
    "-y",
    "@zennomi/steai-wallet-bridge@0.1.0",
    "serve",
  ]);
  const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  assert.equal(commandRuntime(cliPath).distributed, false);
  assert.equal(
    commandRuntime(
      "/different/node_modules/@zennomi/steai-wallet-bridge/dist/cli.js",
    ).distributed,
    true,
  );
  assert.throws(() => createClientEntry("relative", runtime));
  assert.throws(() =>
    createClientEntry("/home", { ...runtime, cliPath: "relative" }),
  );
});

test("platform config locations are pure and injectable", () => {
  assert.equal(
    clientPaths("/test", "darwin").claude,
    "/test/Library/Application Support/Claude/claude_desktop_config.json",
  );
  assert.equal(
    clientPaths("/test", "linux").claude,
    "/test/.config/Claude/claude_desktop_config.json",
  );
  assert.equal(clientPaths("/test", "linux").cursor, "/test/.cursor/mcp.json");
  assert.equal(
    clientPaths("C:\\test", "win32", "D:\\AppData").claude,
    "D:\\AppData\\Claude\\claude_desktop_config.json",
  );
});

test("merge preserves unrelated settings/servers with exact original private backup", async (t) => {
  const home = await temp(t);
  const path = join(home, "client.json");
  const original =
    '{"theme":"dark","mcpServers":{"other":{"command":"existing","env":{"TOKEN":"preserve"}}}}\n';
  await writeFile(path, original, { mode: 0o644 });
  const result = await mergeClientConfig(path, entry);
  assert.equal(result.changed, true);
  assert.equal(await readFile(result.backup, "utf8"), original);
  assert.equal((await lstat(result.backup)).mode & 0o777, 0o600);
  assert.equal((await lstat(path)).mode & 0o777, 0o600);
  const parsed = JSON.parse(await readFile(path, "utf8"));
  assert.equal(parsed.theme, "dark");
  assert.deepEqual(
    parsed.mcpServers.other,
    JSON.parse(original).mcpServers.other,
  );
  assert.deepEqual(parsed.mcpServers.steai, entry);
  const bytes = await readFile(path, "utf8");
  const names = await readdir(home);
  assert.deepEqual(await mergeClientConfig(path, entry), { changed: false });
  assert.equal(await readFile(path, "utf8"), bytes);
  assert.deepEqual(await readdir(home), names);
});

test("new client file created without backup; print never touches any path", async (t) => {
  const home = await temp(t);
  const paths = clientPaths(home, "linux");
  await configureClients("print", entry, paths);
  assert.deepEqual(await readdir(home), []);
  const result = await mergeClientConfig(paths.cursor, entry);
  assert.deepEqual(result, { changed: true });
  assert.deepEqual(JSON.parse(await readFile(paths.cursor, "utf8")), {
    mcpServers: { steai: entry },
  });
  assert.deepEqual(await readdir(dirname(paths.cursor)), ["mcp.json"]);
});

for (const content of [
  "not json",
  "[]",
  "null",
  '{"mcpServers":[]}',
  '{"mcpServers":{"steai":{"command":"other"}}}',
]) {
  test(`refuses malformed/differing config without changing or backing up: ${content}`, async (t) => {
    const home = await temp(t);
    const path = join(home, "client.json");
    await writeFile(path, content, { mode: 0o600 });
    await assert.rejects(mergeClientConfig(path, entry));
    assert.equal(await readFile(path, "utf8"), content);
    assert.deepEqual(await readdir(home), ["client.json"]);
  });
}

test("client symlink is refused and unrelated target stays intact", async (t) => {
  const home = await temp(t);
  const source = join(home, "source.json");
  const path = join(home, "client.json");
  await writeFile(source, "{}", { mode: 0o600 });
  await symlink(source, path);
  await assert.rejects(mergeClientConfig(path, entry), /Unsafe/);
  assert.equal(await readFile(source, "utf8"), "{}");
});

test("all preflight rejects an existing conflict before changing first client", async (t) => {
  const home = await temp(t);
  const paths = {
    claude: join(home, "claude.json"),
    cursor: join(home, "cursor.json"),
  };
  await writeFile(paths.claude, "{}", { mode: 0o600 });
  await writeFile(
    paths.cursor,
    '{"mcpServers":{"steai":{"command":"different"}}}',
    { mode: 0o600 },
  );
  await assert.rejects(
    configureClients("all", entry, paths),
    /different steai/,
  );
  assert.equal(await readFile(paths.claude, "utf8"), "{}");
  assert.deepEqual((await readdir(home)).sort(), [
    "claude.json",
    "cursor.json",
  ]);
});
