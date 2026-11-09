import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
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
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { runCli } from "../dist/cli.js";
import { loadConfig } from "../dist/config.js";
import { createPrivateFile } from "../dist/safe-files.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "steai-c2-init-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const messages = [];
  const calls = [];
  const dependencies = {
    home: join(root, "wallet"),
    paths: {
      claude: join(root, "claude.json"),
      cursor: join(root, "cursor.json"),
    },
    runtime: { cliPath: cli, execPath: process.execPath, distributed: false },
    stdout: (message) => messages.push(message),
    stderr: (message) => messages.push(message),
    setupWallet: async (key) => {
      // Prove both files are durable before network activity.
      assert.equal(
        (await readFile(join(dependencies.home, "wallet.key"), "utf8")).trim(),
        key.secret(),
      );
      assert.equal(
        (await loadConfig(dependencies.home)).address,
        key.publicKey(),
      );
      calls.push(key.publicKey());
      return { address: key.publicKey() };
    },
  };
  return { root, dependencies, messages, calls };
}

test("init default prints only, persists key/config before network, repeated init keeps identity", async (t) => {
  const { root, dependencies, messages, calls } = await fixture(t);
  assert.equal(await runCli(["init"], dependencies), 0);
  const keyText = await readFile(join(dependencies.home, "wallet.key"), "utf8");
  const configText = await readFile(
    join(dependencies.home, "config.json"),
    "utf8",
  );
  assert.equal(
    (await lstat(join(dependencies.home, "config.json"))).mode & 0o777,
    0o600,
  );
  assert.deepEqual(await readdir(root), ["wallet"]);
  assert.equal(await runCli(["init"], dependencies), 0);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
  assert.equal(
    await readFile(join(dependencies.home, "config.json"), "utf8"),
    configText,
  );
  assert.equal(
    await readFile(join(dependencies.home, "wallet.key"), "utf8"),
    keyText,
  );
  assert.ok(!messages.join("\n").includes(keyText.trim()));
  assert.ok(messages.join("\n").includes("faucet.circle.com"));
  assert.ok(messages.join("\n").includes(dependencies.home));
});

test("explicit client opt-in merges only temp config; custom home propagated, no seed exposed", async (t) => {
  const { dependencies, messages, calls, root } = await fixture(t);
  const key = Keypair.random();
  const importFile = join(root, "import.key");
  await createPrivateFile(importFile, key.secret());
  await writeFile(
    dependencies.paths.claude,
    '{"mcpServers":{"other":{"command":"keep"}}}',
    { mode: 0o600 },
  );
  assert.equal(
    await runCli(
      [
        "init",
        "--import-secret-file",
        importFile,
        "--client",
        "all",
        "--gateway",
        "https://api.example",
        "--max-per-call",
        "0.01",
        "--daily-budget",
        "0.20",
        "--categories",
        "search,data",
      ],
      dependencies,
    ),
    0,
  );
  assert.equal(calls[0], key.publicKey());
  const config = await loadConfig(dependencies.home);
  assert.deepEqual(config.limits, {
    maxPerCall: "0.01",
    dailyBudget: "0.20",
    allowedCategories: ["search", "data"],
  });
  for (const path of Object.values(dependencies.paths)) {
    const text = await readFile(path, "utf8");
    assert.equal(
      JSON.parse(text).mcpServers.steai.env.STEAI_HOME,
      dependencies.home,
    );
    assert.ok(!text.includes(key.secret()));
  }
  assert.equal(
    JSON.parse(await readFile(dependencies.paths.claude, "utf8")).mcpServers
      .other.command,
    "keep",
  );
  assert.ok(
    (await readdir(root)).some((name) => name.includes("steai-backup")),
  );
  assert.ok(!messages.join("\n").includes(key.secret()));
  assert.equal(await runCli(["init"], dependencies), 0);
  assert.deepEqual(await loadConfig(dependencies.home), config);
  assert.equal(
    await runCli(["init", "--daily-budget", "999"], dependencies),
    1,
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(await loadConfig(dependencies.home), config);
});

test("network failure retains identity/config and retry resumes without printing exception", async (t) => {
  const { dependencies, messages, calls } = await fixture(t);
  assert.equal(
    await runCli(["init"], {
      ...dependencies,
      setupWallet: async (key) => {
        throw new Error(`SDK failed ${key.secret()}`);
      },
    }),
    1,
  );
  const key = (
    await readFile(join(dependencies.home, "wallet.key"), "utf8")
  ).trim();
  assert.equal(await runCli(["init"], dependencies), 0);
  assert.equal(calls[0], Keypair.fromSecret(key).publicKey());
  assert.ok(!messages.join("\n").includes(key));
  assert.deepEqual((await readdir(dependencies.home)).sort(), [
    "config.json",
    "spend-ledger.json",
    "wallet.key",
  ]);
});

test("CLI refuses symlink imports and different imports without network or overwrites", async (t) => {
  const { dependencies, calls, root } = await fixture(t);
  assert.equal(await runCli(["init"], dependencies), 0);
  const before = await readFile(join(dependencies.home, "wallet.key"), "utf8");
  const importFile = join(root, "other.key");
  await createPrivateFile(importFile, Keypair.random().secret());
  const alias = join(root, "alias");
  await symlink(importFile, alias);
  assert.equal(
    await runCli(["init", "--import-secret-file", alias], dependencies),
    1,
  );
  assert.equal(
    await runCli(["init", "--import-secret-file", importFile], dependencies),
    1,
  );
  assert.equal(calls.length, 1);
  assert.equal(
    await readFile(join(dependencies.home, "wallet.key"), "utf8"),
    before,
  );
});

test("help/version/invalid flags touch neither home nor network, argv errors are redacted", async (t) => {
  const { dependencies, calls, root, messages } = await fixture(t);
  for (const args of [["--help"], ["-h"], ["--version"], ["init", "--help"]])
    assert.equal(await runCli(args, dependencies), 0);
  const marker = "PRIVATE-ARGUMENT-MUST-NOT-BE-ECHOED";
  for (const args of [
    ["status"],
    ["serve", "--unexpected"],
    ["limits"],
    ["init", "--secret", marker],
    ["init", marker],
    ["init", "--gateway", "http://attacker.example"],
    ["init", "--client", marker],
    ["init", "--daily-budget", "-1"],
    ["init", "--client", "print", "--client", "all"],
  ])
    assert.equal(await runCli(args, dependencies), 1);
  assert.deepEqual(await readdir(root), []);
  assert.equal(calls.length, 0);
  assert.ok(!messages.join("\n").includes(marker));
});

test("unsafe initialized config is refused before network", async (t) => {
  const { dependencies, calls } = await fixture(t);
  assert.equal(await runCli(["init"], dependencies), 0);
  const path = join(dependencies.home, "config.json");
  await chmod(path, 0o644);
  assert.equal(await runCli(["init"], dependencies), 1);
  assert.equal(calls.length, 1);
});

test("init never recreates an initialized missing budget ledger", async (t) => {
  const { dependencies, calls } = await fixture(t);
  assert.equal(await runCli(["init"], dependencies), 0);
  const config = await loadConfig(dependencies.home);
  assert.ok(config.spendLedgerId);
  await rm(join(dependencies.home, "spend-ledger.json"));
  assert.equal(await runCli(["init"], dependencies), 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(await loadConfig(dependencies.home), config);
});

test("actual CLI binary help/version works directly and through bin-style symlink", async (t) => {
  const { root } = await fixture(t);
  const alias = join(root, "steai-wallet-bridge");
  await symlink(cli, alias);
  for (const binary of [cli, alias]) {
    for (const args of [["--help"], ["--version"]]) {
      const result = spawnSync(process.execPath, [binary, ...args], {
        encoding: "utf8",
        env: { PATH: process.env.PATH, STEAI_HOME: join(root, "unused") },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /0\.1\.0/);
      assert.equal(result.stderr, "");
    }
  }
  assert.deepEqual(await readdir(root), ["steai-wallet-bridge"]);
});
