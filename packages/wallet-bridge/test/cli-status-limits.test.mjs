import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { runCli } from "../dist/cli.js";
import {
  makeConfig,
  saveInitialConfig,
  loadConfig,
  TESTNET,
} from "../dist/config.js";
import { SpendLedger } from "../dist/spend-ledger.js";
import { createPrivateFile } from "../dist/safe-files.js";
import { readWalletBalances } from "../dist/wallet.js";

const input = {
  serviceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  serviceSlug: "echo",
  category: "text",
  price: "0.01",
  input: { secret: "PRIVATE-BODY" },
};
async function fixture(t) {
  const home = await mkdtemp(join(await realpath(tmpdir()), "steai-c6-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const key = Keypair.random();
  await createPrivateFile(join(home, "wallet.key"), key.secret());
  await saveInitialConfig(
    home,
    makeConfig(key.publicKey(), { allowedCategories: ["text"] }),
  );
  const ledger = new SpendLedger(home);
  await ledger.initialize();
  const stdout = [],
    stderr = [];
  let balanceCalls = 0;
  const deps = {
    home,
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    readBalances: async (address) => {
      balanceCalls++;
      assert.equal(address, key.publicKey());
      return { xlm: "9999.0000000", usdc: "12.3456789" };
    },
  };
  return {
    home,
    key,
    ledger,
    stdout,
    stderr,
    deps,
    balanceCalls: () => balanceCalls,
  };
}

test("status formats public balances, UTC spend/limits and recovery IDs without raw secrets or writes", async (t) => {
  const f = await fixture(t);
  const paid = await f.ledger.reserve(input);
  await f.ledger.beginSigning(paid.id);
  await f.ledger.recordGatewayOutcome(paid.id, {
    source: "gateway",
    conclusive: true,
    charged: true,
    requestId: "paid",
    transactionHash: "a".repeat(64),
  });
  const row = await f.ledger.reserve(input);
  await f.ledger.beginSigning(row.id);
  await f.ledger.markUnknown(row.id);
  const ledgerBefore = await readFile(
    join(f.home, "spend-ledger.json"),
    "utf8",
  );
  assert.equal(await runCli(["status"], f.deps), 0);
  const status = JSON.parse(f.stdout[0]);
  assert.equal(status.address, f.key.publicKey());
  assert.equal(status.network, TESTNET.network);
  assert.deepEqual(status.balances, {
    xlm: "9999.0000000",
    usdc: "12.3456789",
  });
  assert.equal(status.summary.dayUtc, new Date().toISOString().slice(0, 10));
  assert.equal(status.summary.confirmedToday, "0.0100000");
  assert.equal(status.summary.reserved, "0.0100000");
  assert.equal(status.summary.remaining, "0.9800000");
  assert.equal(status.summary.maxPerCall, "0.1000000");
  assert.deepEqual(status.summary.allowedCategories, ["text"]);
  assert.deepEqual(status.pendingReservationIds, [row.id]);
  assert.match(f.stdout[1], /NEVER retry with a new call/);
  const text = f.stdout.join("\n") + f.stderr.join("\n");
  for (const secret of [
    f.key.secret(),
    row.resultToken,
    row.idempotencyKey,
    row.bodyFingerprint,
    "PRIVATE-BODY",
    "paymentHeader",
    "signingStartedAt",
  ])
    assert.ok(!text.includes(secret));
  assert.equal(
    await readFile(join(f.home, "spend-ledger.json"), "utf8"),
    ledgerBefore,
  );
  assert.equal(f.balanceCalls(), 1);
});

test("partial limits updates retain other policy and byte-identical spend/key history", async (t) => {
  const f = await fixture(t);
  const row = await f.ledger.reserve(input);
  await f.ledger.beginSigning(row.id);
  const before = await readFile(join(f.home, "spend-ledger.json"), "utf8");
  const original = await loadConfig(f.home);
  assert.equal(await runCli(["limits", "--daily-budget", "0.005"], f.deps), 0);
  let config = await loadConfig(f.home);
  assert.deepEqual(config.limits, { ...original.limits, dailyBudget: "0.005" });
  assert.equal(config.spendLedgerId, original.spendLedgerId);
  assert.equal((await f.ledger.summary()).remaining, "0.0000000");
  await assert.rejects(f.ledger.reserve(input), /daily/i);
  assert.equal(
    await runCli(
      ["limits", "--categories", " IMAGE ,Text", "--max-per-call", "0"],
      f.deps,
    ),
    0,
  );
  config = await loadConfig(f.home);
  assert.deepEqual(config.limits.allowedCategories, ["image", "text"]);
  assert.equal(config.limits.dailyBudget, "0.005");
  assert.equal(config.limits.maxPerCall, "0");
  assert.equal(await runCli(["limits", "--categories", ""], f.deps), 0);
  assert.deepEqual((await loadConfig(f.home)).limits.allowedCategories, []);
  assert.equal(
    await readFile(join(f.home, "spend-ledger.json"), "utf8"),
    before,
  );
  assert.equal(
    (await readFile(join(f.home, "wallet.key"), "utf8")).trim(),
    f.key.secret(),
  );
  assert.equal(f.balanceCalls(), 0);
});

test("limits validates flags and amounts without state reset or sensitive argument echo", async (t) => {
  const f = await fixture(t);
  const config = await readFile(join(f.home, "config.json"), "utf8");
  const ledger = await readFile(join(f.home, "spend-ledger.json"), "utf8");
  for (const args of [
    ["limits"],
    ["limits", "--gateway", "PRIVATE-ARG"],
    ["limits", "--client", "claude"],
    ["limits", "PRIVATE-ARG"],
    ["limits", "--daily-budget", "-1"],
    ["limits", "--max-per-call", "1e2"],
    ["limits", "--max-per-call", "0.12345678"],
    ["limits", "--daily-budget", "1", "--daily-budget", "2"],
    ["limits", "--categories", "text,,image"],
    ["limits", "--daily-budget", "PRIVATE-ARG"],
    ["status", "--unknown", "PRIVATE-ARG"],
  ]) {
    assert.equal(await runCli(args, f.deps), 1, args.join(" "));
    assert.equal(await readFile(join(f.home, "config.json"), "utf8"), config);
    assert.equal(
      await readFile(join(f.home, "spend-ledger.json"), "utf8"),
      ledger,
    );
  }
  assert.equal(f.stdout.length, 0);
  assert.ok(!f.stderr.join("\n").includes("PRIVATE-ARG"));
  assert.equal(f.balanceCalls(), 0);
});

for (const broken of ["missing", "corrupt", "locked"])
  test(`status/limits fail closed on ${broken} state without resetting history`, async (t) => {
    const f = await fixture(t);
    if (broken === "missing") await rm(join(f.home, "spend-ledger.json"));
    if (broken === "corrupt")
      await writeFile(
        join(f.home, "spend-ledger.json"),
        "PRIVATE-CORRUPT-STATE",
      );
    if (broken === "locked")
      await createPrivateFile(join(f.home, ".spend-ledger.lock"), "stale");
    const before = await readFile(join(f.home, "config.json"), "utf8");
    for (const args of [["status"], ["limits", "--daily-budget", "2"]])
      assert.equal(await runCli(args, f.deps), 1);
    assert.equal(await readFile(join(f.home, "config.json"), "utf8"), before);
    assert.equal(f.balanceCalls(), 0);
    assert.equal(f.stdout.length, 0);
    assert.ok(!f.stderr.join("\n").includes("PRIVATE-CORRUPT-STATE"));
  });

test("status RPC failures are sanitized and help/version require no balances", async (t) => {
  const f = await fixture(t);
  assert.equal(
    await runCli(["status"], {
      ...f.deps,
      readBalances: async () => {
        throw new Error("PRIVATE-RPC");
      },
    }),
    1,
  );
  assert.equal(f.stdout.length, 0);
  assert.ok(!f.stderr.join("\n").includes("PRIVATE-RPC"));
  for (const args of [
    ["--help"],
    ["status", "--help"],
    ["limits", "--help"],
    ["serve", "--help"],
    ["--version"],
  ])
    assert.equal(await runCli(args, f.deps), 0);
  assert.match(f.stdout[0], /limits requires at least one option/);
  assert.equal(f.stdout.at(-1), "0.1.0");
  assert.equal(f.balanceCalls(), 0);
});

test("balance helper uses read-only RPC for native and USDC totals, rejects network/response errors", async () => {
  const address = Keypair.random().publicKey();
  const keys = [];
  const rpc = {
    getNetwork: async () => ({ passphrase: TESTNET.networkPassphrase }),
    getLedgerEntries: async (key) => {
      keys.push(key.type);
      return {
        entries: [
          {
            val: {
              type: key.type,
              value: {
                balance: key.type === "account" ? 123000000n : 987654321n,
              },
            },
          },
        ],
      };
    },
  };
  assert.deepEqual(await readWalletBalances(address, rpc), {
    xlm: "12.3000000",
    usdc: "98.7654321",
  });
  assert.deepEqual(keys, ["trustline", "account"]);
  assert.deepEqual(
    await readWalletBalances(address, {
      ...rpc,
      getLedgerEntries: async () => ({ entries: [] }),
    }),
    { xlm: "0.0000000", usdc: "0.0000000" },
  );
  await assert.rejects(
    readWalletBalances(address, {
      ...rpc,
      getNetwork: async () => ({ passphrase: "mainnet" }),
    }),
    /not Stellar Testnet/,
  );
  await assert.rejects(
    readWalletBalances(address, {
      ...rpc,
      getLedgerEntries: async (key) => {
        if (key.type === "account") throw new Error("PRIVATE-RPC");
        return { entries: [] };
      },
    }),
    { message: "Unable to read Testnet wallet balances." },
  );
});
