import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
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
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { loadConfig, makeConfig, saveInitialConfig } from "../dist/config.js";
import { fingerprintBody } from "../dist/request-fingerprint.js";
import {
  SpendLedger,
  SPEND_LEDGER_FILE,
  SPEND_LOCK_FILE,
} from "../dist/spend-ledger.js";
import { atomicWriteFile, createPrivateFile } from "../dist/safe-files.js";

const input = {
  serviceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  serviceSlug: "private-service",
  category: " SEARCH ",
  price: "0.1",
  input: { message: "PRIVATE-BODY-CONTENT" },
};
const falseEvidence = (requestId = "request-1") => ({
  source: "gateway",
  conclusive: true,
  requestId,
  charged: false,
});
const trueEvidence = (requestId = "request-1") => ({
  source: "gateway",
  conclusive: true,
  requestId,
  charged: true,
  transactionHash: "a".repeat(64),
});
const neverSent = { confirmedNeverSignedOrSent: true };
async function fixture(t, limits = {}, initialize = true) {
  const home = await mkdtemp(join(await realpath(tmpdir()), "steai-c3-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  let now = "2026-11-05T00:00:00.000Z";
  await saveInitialConfig(
    home,
    makeConfig(Keypair.random().publicKey(), {
      maxPerCall: "1",
      dailyBudget: "1",
      ...limits,
    }),
  );
  const ledger = new SpendLedger(home, () => new Date(now));
  if (initialize) await ledger.initialize();
  return {
    home,
    ledger,
    setTime: (value) => {
      now = value;
    },
    path: join(home, SPEND_LEDGER_FILE),
  };
}
async function persisted(path) {
  return JSON.parse(await readFile(path, "utf8"));
}
async function replaceJson(path, value) {
  const old = await readFile(path, "utf8");
  await atomicWriteFile(path, JSON.stringify(value), old);
}

function worker(home, mode = "reserve") {
  const child = spawn(
    process.execPath,
    [
      fileURLToPath(new URL("./fixtures/ledger-worker.mjs", import.meta.url)),
      home,
      mode,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stdout = "",
    stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const result = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) =>
      resolve({ code, signal, stdout, stderr }),
    );
  });
  return { child, result };
}

test("initialization is explicit, pinned, exclusive and repeat-safe", async (t) => {
  const { ledger, home, path } = await fixture(t, {}, false);
  await assert.rejects(ledger.reserve(input), /uninitialized/);
  await ledger.initialize();
  const config = await loadConfig(home);
  const initial = await readFile(path, "utf8");
  assert.equal(config.spendLedgerId, JSON.parse(initial).id);
  assert.equal((await lstat(path)).mode & 0o777, 0o600);
  await ledger.initialize();
  assert.equal(await readFile(path, "utf8"), initial);
  assert.deepEqual((await readdir(home)).sort(), [
    "config.json",
    "spend-ledger.json",
  ]);
});

test("reserve persists immutable identity, random capabilities and fingerprint before returning", async (t) => {
  const { ledger, home, path } = await fixture(t);
  const first = await ledger.reserve(input);
  const second = await ledger.reserve(input);
  assert.equal(first.amountAtomic, "1000000");
  assert.equal(first.category, "search");
  assert.equal(first.bodyFingerprint, fingerprintBody(input.input));
  assert.equal(Buffer.from(first.resultToken, "base64url").length, 32);
  assert.notEqual(first.resultToken, second.resultToken);
  assert.notEqual(first.idempotencyKey, second.idempotencyKey);
  const config = await loadConfig(home);
  assert.equal(first.binding.payer, config.address);
  assert.equal(first.binding.gatewayUrl, config.gatewayUrl);
  const bytes = await readFile(path, "utf8");
  assert.ok(bytes.includes(first.resultToken));
  assert.ok(!bytes.includes("PRIVATE-BODY-CONTENT"));
  const restarted = new SpendLedger(
    home,
    () => new Date("2026-11-05T00:00:00.000Z"),
  );
  assert.deepEqual(await restarted.getReservation(first.id), first);
  first.amountAtomic = "1";
  first.resultToken = "tampered";
  first.binding.payer = "tampered";
  assert.equal((await ledger.getReservation(first.id)).amountAtomic, "1000000");
  assert.equal((await ledger.summary()).reserved, "0.2000000");
});

test("summary and errors never expose tokens, keys, fingerprints or provider data", async (t) => {
  const { ledger, path } = await fixture(t);
  const row = await ledger.reserve(input);
  const summary = JSON.stringify(await ledger.summary());
  for (const sensitive of [
    row.resultToken,
    row.idempotencyKey,
    row.bodyFingerprint,
    input.serviceSlug,
    "PRIVATE-BODY-CONTENT",
  ])
    assert.ok(!summary.includes(sensitive));
  await assert.rejects(
    ledger.reserve({ ...input, price: "PRIVATE-SECRET" }),
    (e) => !e.message.includes("PRIVATE-SECRET"),
  );
  await replaceJson(path, {
    secret: row.resultToken,
    injected: "PRIVATE-SECRET",
  });
  await assert.rejects(
    ledger.summary(),
    (e) =>
      !e.message.includes(row.resultToken) &&
      !e.message.includes("PRIVATE-SECRET"),
  );
});

test("unsent release requires explicit confirmation and is irrevocably barred before signing", async (t) => {
  const { ledger } = await fixture(t);
  const row = await ledger.reserve(input);
  await assert.rejects(ledger.releaseUnsent(row.id, {}), /Explicit/);
  await assert.rejects(
    ledger.releaseUnsent(row.id, { confirmedNeverSignedOrSent: false }),
    /Explicit/,
  );
  await ledger.releaseUnsent(row.id, neverSent);
  await ledger.releaseUnsent(row.id, neverSent);
  assert.equal((await ledger.summary()).reserved, "0.0000000");
  await assert.rejects(ledger.beginSigning(row.id));
  const started = await ledger.reserve(input);
  await ledger.beginSigning(started.id);
  await assert.rejects(ledger.beginSigning(started.id), /already started/);
  await assert.rejects(
    ledger.releaseUnsent(started.id, neverSent),
    /forbidden/,
  );
  await ledger.markUnknown(started.id);
  await assert.rejects(
    ledger.releaseUnsent(started.id, neverSent),
    /forbidden/,
  );
  assert.equal((await ledger.summary()).reserved, "0.1000000");
});

test("terminal gateway outcomes require conclusive evidence and are idempotent, never double counted", async (t) => {
  const { ledger, setTime } = await fixture(t);
  const row = await ledger.reserve(input);
  await assert.rejects(
    ledger.recordGatewayOutcome(row.id, trueEvidence()),
    /identity/,
  );
  await ledger.beginSigning(row.id);
  await ledger.attachRequestId(row.id, "request-1");
  await ledger.markUnknown(row.id, "request-1");
  for (const evidence of [
    { charged: false },
    { ...falseEvidence(), conclusive: false },
    { ...falseEvidence(), source: "provider" },
    { ...trueEvidence(), transactionHash: undefined },
  ]) {
    await assert.rejects(
      ledger.recordGatewayOutcome(row.id, evidence),
      /Conclusive/,
    );
  }
  assert.equal((await ledger.summary()).reserved, "0.1000000");
  await ledger.recordGatewayOutcome(row.id, trueEvidence());
  const resolved = await ledger.getReservation(row.id);
  setTime("2026-11-05T13:00:00.000Z");
  await ledger.recordGatewayOutcome(row.id, trueEvidence());
  assert.equal(
    (await ledger.getReservation(row.id)).resolvedAt,
    resolved.resolvedAt,
  );
  const summary = await ledger.summary();
  assert.equal(summary.confirmedToday, "0.1000000");
  assert.equal(summary.reserved, "0.0000000");
  await assert.rejects(
    ledger.recordGatewayOutcome(row.id, falseEvidence()),
    /Conflicting/,
  );
  await assert.rejects(ledger.markUnknown(row.id));
  await assert.rejects(ledger.attachRequestId(row.id, "different"));
  const failed = await ledger.reserve(input);
  await ledger.beginSigning(failed.id);
  await ledger.recordGatewayOutcome(failed.id, falseEvidence("request-2"));
  await ledger.recordGatewayOutcome(failed.id, falseEvidence("request-2"));
  assert.equal((await ledger.summary()).committed, "0.1000000");
});

test("all unresolved reservations survive UTC rollover; delayed confirmation counts today only once", async (t) => {
  const { ledger, setTime, home } = await fixture(t);
  const paid = await ledger.reserve({ ...input, price: "0.4" });
  await ledger.beginSigning(paid.id);
  await ledger.recordGatewayOutcome(paid.id, trueEvidence("paid"));
  const unknown = await ledger.reserve({ ...input, price: "0.4" });
  await ledger.beginSigning(unknown.id);
  await ledger.markUnknown(unknown.id);
  const unsent = await ledger.reserve({ ...input, price: "0.2" });
  assert.equal((await ledger.summary()).remaining, "0.0000000");
  setTime("2026-11-06T00:00:00.000Z");
  let summary = await ledger.summary();
  assert.equal(summary.confirmedToday, "0.0000000");
  assert.equal(summary.reserved, "0.6000000");
  await assert.rejects(
    ledger.reserve({ ...input, price: "0.4000001" }),
    (e) => e.reason === "daily_budget",
  );
  const resumed = new SpendLedger(
    home,
    () => new Date("2026-11-06T00:00:00.000Z"),
  );
  assert.equal((await resumed.listPending()).length, 2);
  await resumed.recordGatewayOutcome(unknown.id, trueEvidence("unknown"));
  summary = await resumed.summary();
  assert.equal(summary.confirmedToday, "0.4000000");
  assert.equal(summary.reserved, "0.2000000");
  await resumed.recordGatewayOutcome(paid.id, trueEvidence("paid"));
  assert.equal((await resumed.summary()).confirmedToday, "0.4000000");
  await resumed.releaseUnsent(unsent.id, neverSent);
  assert.equal((await resumed.summary()).remaining, "0.6000000");
});

test("fresh policy is read under lock for reserve and beginSigning; updates preserve identity", async (t) => {
  const { ledger, home } = await fixture(t);
  const before = await loadConfig(home);
  const row = await ledger.reserve({ ...input, maxPrice: "0.1" });
  const second = new SpendLedger(
    home,
    () => new Date("2026-11-05T00:00:00.000Z"),
  );
  await second.updateLimits({
    maxPerCall: "0.05",
    dailyBudget: "1",
    allowedCategories: [],
  });
  await assert.rejects(
    ledger.beginSigning(row.id),
    (e) => e.reason === "max_per_call",
  );
  await assert.rejects(
    ledger.reserve(input),
    (e) => e.reason === "max_per_call",
  );
  await ledger.releaseUnsent(row.id, neverSent);
  await second.updateLimits({
    maxPerCall: "1",
    dailyBudget: "0.05",
    allowedCategories: [],
  });
  await assert.rejects(
    ledger.reserve(input),
    (e) => e.reason === "daily_budget",
  );
  await second.updateLimits({
    maxPerCall: "1",
    dailyBudget: "1",
    allowedCategories: ["data"],
  });
  await assert.rejects(
    ledger.reserve(input),
    (e) => e.reason === "category_not_allowed",
  );
  await second.updateLimits({
    maxPerCall: "1",
    dailyBudget: "1",
    allowedCategories: ["Search"],
  });
  await assert.rejects(
    ledger.reserve({ ...input, maxPrice: "0.09" }),
    (e) => e.reason === "max_per_call",
  );
  await ledger.reserve({ ...input, maxPrice: "999" });
  assert.equal((await loadConfig(home)).spendLedgerId, before.spendLedgerId);
});

test("clock rollback blocks spending and doesn't silently recalculate a different day's budget", async (t) => {
  const { ledger, setTime } = await fixture(t);
  setTime("2026-11-06T00:00:00.000Z");
  await ledger.reserve(input);
  setTime("2026-11-05T23:59:59.000Z");
  await assert.rejects(ledger.reserve(input), /backwards/);
  await assert.rejects(ledger.summary(), /backwards/);
});

test("missing initialized state and crash between config pin/state creation never reset budget", async (t) => {
  const { ledger, home, path } = await fixture(t);
  await ledger.reserve(input);
  const config = await loadConfig(home);
  await rm(path);
  await assert.rejects(ledger.reserve(input), /missing/);
  await assert.rejects(ledger.initialize(), /missing/);
  assert.equal((await loadConfig(home)).spendLedgerId, config.spendLedgerId);
  // The same persisted shape occurs if init crashes after pinning but before creating state.
  await assert.rejects(new SpendLedger(home).initialize(), /missing/);
});

test("orphan state without config pin cannot be adopted/reset", async (t) => {
  const { ledger, home } = await fixture(t);
  const configPath = join(home, "config.json");
  const config = await persisted(configPath);
  delete config.spendLedgerId;
  await replaceJson(configPath, config);
  await assert.rejects(ledger.initialize(), /Unbound/);
  await assert.rejects(ledger.reserve(input), /uninitialized/);
});

for (const [name, corrupt] of [
  [
    "invalid amount",
    (s) => {
      s.reservations[0].amountAtomic = "-1";
    },
  ],
  [
    "terminal without evidence",
    (s) => {
      s.reservations[0].state = "not_charged";
    },
  ],
  [
    "duplicate record",
    (s) => {
      s.reservations.push(s.reservations[0]);
    },
  ],
  [
    "invalid token",
    (s) => {
      s.reservations[0].resultToken = "secret";
    },
  ],
  [
    "wrong ledger identity",
    (s) => {
      s.id = randomUUID();
    },
  ],
  [
    "wrong payer binding",
    (s) => {
      s.binding.payer = Keypair.random().publicKey();
    },
  ],
  [
    "wrong gateway binding",
    (s) => {
      s.binding.gatewayUrl = "https://different.example";
    },
  ],
  [
    "unknown without signing marker",
    (s) => {
      s.reservations[0].state = "unknown";
    },
  ],
  [
    "illegal chronology",
    (s) => {
      s.reservations[0].createdAt = "2026-11-06T00:00:00.000Z";
    },
  ],
  [
    "unexpected input storage",
    (s) => {
      s.reservations[0].input = "PRIVATE-CONTENT";
    },
  ],
]) {
  test(`corrupt ledger fails closed without modifying it: ${name}`, async (t) => {
    const { ledger, path } = await fixture(t);
    await ledger.reserve(input);
    const state = await persisted(path);
    corrupt(state);
    await replaceJson(path, state);
    const bytes = await readFile(path, "utf8");
    await assert.rejects(ledger.summary());
    await assert.rejects(ledger.reserve(input));
    await assert.rejects(ledger.initialize());
    assert.equal(await readFile(path, "utf8"), bytes);
  });
}

test("corrupt JSON/oversized files/symlinks are never treated as an empty ledger", async (t) => {
  const { ledger, home, path } = await fixture(t);
  for (const text of ["invalid-json-PRIVATE-CONTENT", "x".repeat(1_048_577)]) {
    await writeFile(path, text, { mode: 0o600 });
    await assert.rejects(
      ledger.reserve(input),
      (e) => !e.message.includes("PRIVATE-CONTENT"),
    );
    await assert.rejects(ledger.initialize());
  }
  await rm(path);
  const target = join(home, "target");
  await createPrivateFile(target, "{}");
  await symlink(target, path);
  await assert.rejects(ledger.summary());
  assert.equal(await readFile(target, "utf8"), "{}");
});

test("config payer or gateway edits cannot reinterpret existing reservations", async (t) => {
  const { ledger, home } = await fixture(t);
  await ledger.reserve(input);
  const path = join(home, "config.json");
  const original = await persisted(path);
  for (const change of [
    { address: Keypair.random().publicKey() },
    { gatewayUrl: "https://different.example" },
  ]) {
    await replaceJson(path, { ...original, ...change });
    await assert.rejects(ledger.summary());
    await assert.rejects(ledger.reserve(input));
  }
});

test("request identity cannot be attached to a second reservation", async (t) => {
  const { ledger } = await fixture(t);
  const first = await ledger.reserve(input);
  const second = await ledger.reserve(input);
  await ledger.beginSigning(first.id);
  await ledger.beginSigning(second.id);
  await ledger.attachRequestId(first.id, "one-gateway-request");
  await assert.rejects(
    ledger.attachRequestId(second.id, "one-gateway-request"),
  );
  assert.equal((await ledger.getReservation(second.id)).requestId, undefined);
  assert.equal((await ledger.summary()).reserved, "0.2000000");
});

test("bounded ledger refuses more records without pruning existing history", async (t) => {
  const { ledger, path } = await fixture(t);
  await ledger.reserve(input);
  const state = await persisted(path);
  const template = state.reservations[0];
  state.reservations = Array.from({ length: 500 }, () => ({
    ...template,
    id: randomUUID(),
    idempotencyKey: randomUUID(),
    resultToken: randomBytes(32).toString("base64url"),
    amountAtomic: "1",
  }));
  await replaceJson(path, state);
  assert.equal((await ledger.summary()).pendingCount, 500);
  await assert.rejects(ledger.reserve(input), /full/);
  assert.equal((await persisted(path)).reservations.length, 500);
});

test(
  "concurrent OS processes sharing home cannot overspend",
  { timeout: 20_000 },
  async (t) => {
    const { home, ledger, setTime } = await fixture(t);
    setTime("2026-11-05T12:00:00.000Z");
    const workers = Array.from({ length: 8 }, () => worker(home));
    t.after(() => workers.forEach(({ child }) => child.kill("SIGKILL")));
    const results = await Promise.all(workers.map((w) => w.result));
    for (const result of results) {
      assert.equal(result.code, 0, result.stderr);
      assert.equal(result.stderr, "");
    }
    assert.equal(
      results.filter((r) => r.stdout.trim() === "reserved").length,
      3,
    );
    assert.equal(
      results.filter((r) => r.stdout.trim() === "budget-blocked").length,
      5,
    );
    assert.equal((await ledger.summary()).reserved, "0.9000000");
    await ledger.reserve(input); // Exact remaining 0.1, no float drift.
    await assert.rejects(
      ledger.reserve({ ...input, price: "0.0000001" }),
      (e) => e.reason === "daily_budget",
    );
  },
);

test(
  "process killed after durable signing marker retains its reservation across midnight",
  { timeout: 10_000 },
  async (t) => {
    const { home } = await fixture(t);
    const job = worker(home, "crash");
    t.after(() => job.child.kill("SIGKILL"));
    const result = await job.result;
    assert.equal(result.signal, "SIGKILL");
    const restarted = new SpendLedger(
      home,
      () => new Date("2026-11-06T00:00:00.000Z"),
    );
    assert.equal((await restarted.summary()).reserved, "0.3000000");
    const [row] = await restarted.listPending();
    assert.ok(row.signingStartedAt);
    await assert.rejects(restarted.releaseUnsent(row.id, neverSent));
    await assert.rejects(restarted.beginSigning(row.id));
  },
);

test(
  "stale lock from a killed process blocks all spending; it is never stolen",
  { timeout: 10_000 },
  async (t) => {
    const { home, ledger } = await fixture(t);
    const job = worker(home, "lock");
    t.after(() => job.child.kill("SIGKILL"));
    await once(job.child.stdout, "data");
    job.child.kill("SIGKILL");
    await job.result;
    await assert.rejects(ledger.reserve(input), /locked/);
    await assert.rejects(ledger.initialize(), /locked/);
    assert.ok(await lstat(join(home, SPEND_LOCK_FILE)));
  },
);
