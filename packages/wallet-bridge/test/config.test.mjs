import assert from "node:assert/strict";
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import {
  loadConfig,
  makeConfig,
  normalizeGateway,
  parseConfig,
  resolveSteaiHome,
  TESTNET,
} from "../dist/config.js";
import {
  atomicWriteFile,
  createPrivateFile,
  ensurePrivateHome,
  readSafeFile,
  withFileLock,
} from "../dist/safe-files.js";
import { loadOrCreateWallet } from "../dist/wallet.js";

async function temp(t) {
  const path = await mkdtemp(join(await realpath(tmpdir()), "steai-c2-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

test("config pins testnet, defaults, validates decimals without floating point", () => {
  const address = Keypair.random().publicKey();
  const config = makeConfig(address);
  assert.deepEqual(config.limits, {
    maxPerCall: "0.10",
    dailyBudget: "1.00",
    allowedCategories: [],
  });
  assert.equal(config.rpcUrl, TESTNET.rpcUrl);
  assert.equal(config.network, "stellar:testnet");
  assert.equal(
    makeConfig(address, { maxPerCall: "0.0000001" }).limits.maxPerCall,
    "0.0000001",
  );
  for (const value of [
    "-1",
    "1e2",
    "0.00000001",
    "Infinity",
    "01",
    "",
    "922337203685.4775808",
  ]) {
    assert.throws(() => makeConfig(address, { dailyBudget: value }));
  }
  for (const change of [
    { network: "stellar:pubnet" },
    { rpcUrl: "https://attacker.example" },
    { usdcIssuer: address },
    { usdcContractId: "COTHER" },
    { secret: "not allowed" },
  ]) {
    assert.throws(() => parseConfig({ ...config, ...change }));
  }
  assert.equal(
    makeConfig(address, {}, makeConfig(address, { maxPerCall: "0.02" })).limits
      .maxPerCall,
    "0.02",
  );
  assert.throws(() => makeConfig(address, { allowedCategories: ["", "\n"] }));
});

test("gateway HTTPS except loopback HTTP, credentials/query/fragment rejected", () => {
  for (const url of [
    "https://api.example/",
    "http://localhost:3000/",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
  ]) {
    assert.equal(normalizeGateway(url), url.replace(/\/$/, ""));
  }
  for (const url of [
    "http://api.example",
    "http://localhost.attacker",
    "https://user:pass@example.com",
    "https://@example.com",
    "http:localhost",
    "https://example.com?",
    "https://example.com#",
    "https://example.com?a=1",
    "file:///tmp",
    " https://example.com",
    "https://example.com\\secret",
    "/relative",
  ]) {
    assert.throws(() => normalizeGateway(url));
  }
  assert.equal(
    resolveSteaiHome(undefined, "/users/test"),
    "/users/test/.steai",
  );
  assert.throws(() => resolveSteaiHome("relative"));
  assert.throws(() => resolveSteaiHome(""));
});

test("new wallet is private, exclusive, and stable on repeated initialization", async (t) => {
  const parent = await temp(t);
  const home = join(parent, "wallet");
  await ensurePrivateHome(home);
  const first = await loadOrCreateWallet(home);
  const second = await loadOrCreateWallet(home);
  assert.equal(first.publicKey(), second.publicKey());
  assert.equal((await lstat(home)).mode & 0o777, 0o700);
  assert.equal((await lstat(join(home, "wallet.key"))).mode & 0o777, 0o600);
  assert.equal((await lstat(join(home, "wallet.key"))).nlink, 1);
  await assert.rejects(
    createPrivateFile(join(home, "wallet.key"), "replacement"),
  );
  assert.equal(
    (await readFile(join(home, "wallet.key"), "utf8")).trim(),
    first.secret(),
  );
});

test("imports only private file, refuses different key/address and missing initialized key", async (t) => {
  const home = await temp(t);
  const key = Keypair.random();
  const source = join(home, "source.key");
  await createPrivateFile(source, key.secret());
  assert.equal(
    (await loadOrCreateWallet(home, source)).publicKey(),
    key.publicKey(),
  );
  assert.equal(
    (await loadOrCreateWallet(home, source, key.publicKey())).publicKey(),
    key.publicKey(),
  );
  const other = join(home, "other.key");
  await createPrivateFile(other, Keypair.random().secret());
  await assert.rejects(
    loadOrCreateWallet(home, other),
    /different initialized wallet/,
  );
  await assert.rejects(
    loadOrCreateWallet(home, undefined, Keypair.random().publicKey()),
    /different initialized wallet/,
  );
  const secondHome = join(home, "empty");
  await ensurePrivateHome(secondHome);
  await assert.rejects(
    loadOrCreateWallet(secondHome, undefined, key.publicKey()),
    /key is missing/,
  );
  assert.equal(
    (await loadOrCreateWallet(secondHome, source, key.publicKey())).publicKey(),
    key.publicKey(),
  );
  await chmod(source, 0o644);
  await assert.rejects(loadOrCreateWallet(home, source), /0600/);
});

test("refuses unsafe home, parent symlinks, key symlinks and hardlinks", async (t) => {
  const parent = await temp(t);
  const home = join(parent, "wallet");
  await mkdir(home, { mode: 0o755 });
  await assert.rejects(ensurePrivateHome(home), /0700/);
  await chmod(home, 0o700);
  const alias = join(parent, "alias");
  await symlink(home, alias);
  await assert.rejects(ensurePrivateHome(alias), /symbolic/);
  await assert.rejects(ensurePrivateHome(join(alias, "child")), /symbolic/);
  const source = join(parent, "source.key");
  await createPrivateFile(source, Keypair.random().secret());
  await symlink(source, join(home, "wallet.key"));
  await assert.rejects(loadOrCreateWallet(home), /Unsafe file/);
  await rm(join(home, "wallet.key"));
  await link(source, join(home, "wallet.key"));
  await assert.rejects(loadOrCreateWallet(home), /Unsafe file/);
  await assert.rejects(readSafeFile(alias), /Unsafe file/);
});

test("bounded reads, invalid keys and invalid JSON do not include contents in errors", async (t) => {
  const home = await temp(t);
  const marker = "PRIVATE-CONTENT-MUST-NOT-APPEAR";
  await createPrivateFile(join(home, "wallet.key"), marker);
  await assert.rejects(
    loadOrCreateWallet(home),
    (error) => !error.message.includes(marker),
  );
  await createPrivateFile(join(home, "large"), "x".repeat(200));
  await assert.rejects(readSafeFile(join(home, "large"), true, 128));
  await createPrivateFile(join(home, "config.json"), marker);
  await assert.rejects(
    loadConfig(home),
    (error) => !error.message.includes(marker),
  );
});

test("atomic writes compare old content, reject symlinks and leave no temporary files", async (t) => {
  const home = await temp(t);
  const path = join(home, "config.json");
  await atomicWriteFile(path, "first", undefined);
  await assert.rejects(atomicWriteFile(path, "bad", undefined), /changed/);
  await assert.rejects(atomicWriteFile(path, "bad", "outdated"), /changed/);
  await atomicWriteFile(path, "second", "first");
  assert.equal(await readSafeFile(path), "second");
  assert.equal((await lstat(path)).mode & 0o777, 0o600);
  const alias = join(home, "alias");
  await symlink(path, alias);
  await assert.rejects(atomicWriteFile(alias, "bad", "second"), /Unsafe/);
  assert.equal(await readSafeFile(path), "second");
  assert.deepEqual((await readdir(home)).sort(), ["alias", "config.json"]);
});

test("exclusive locks reject concurrent callers and release after failure", async (t) => {
  const home = await temp(t);
  const path = join(home, "init.lock");
  await withFileLock(path, async () => {
    await assert.rejects(
      withFileLock(path, async () => assert.fail("must not run")),
      /locked/,
    );
  });
  await assert.rejects(
    withFileLock(path, async () => {
      throw new Error("failure");
    }),
  );
  await withFileLock(path, async () => {});
  assert.deepEqual(await readdir(home), []);
});
