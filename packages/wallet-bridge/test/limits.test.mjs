import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  assertSpendingAllowed,
  atomicToDecimal,
  decimalToAtomic,
  MAX_ATOMIC_AMOUNT,
  normalizedCategories,
  SpendingLimitError,
} from "../dist/limits.js";
import {
  fingerprintBody,
  MAX_INPUT_BYTES,
} from "../dist/request-fingerprint.js";

const limits = {
  maxPerCall: "0.10",
  dailyBudget: "1.00",
  allowedCategories: [],
};
const zero = { confirmedTodayAtomic: 0n, reservedAtomic: 0n };

test("atomic USDC conversion is exact, positive and bounded; zero only for caps", () => {
  assert.equal(decimalToAtomic("0.0000001"), 1n);
  assert.equal(decimalToAtomic("0.011"), 110000n);
  assert.equal(decimalToAtomic("922337203685.4775807"), MAX_ATOMIC_AMOUNT);
  assert.equal(atomicToDecimal(MAX_ATOMIC_AMOUNT), "922337203685.4775807");
  assert.equal(atomicToDecimal(3n * decimalToAtomic("0.1")), "0.3000000");
  assert.equal(decimalToAtomic("0.0", true), 0n);
  for (const value of [
    "0",
    "0.0000000",
    "-1",
    "+1",
    "01",
    "1e2",
    "1.",
    ".1",
    " 1",
    "NaN",
    "0.00000001",
    "922337203685.4775808",
    "1".repeat(1000),
    0.1,
    undefined,
  ]) {
    assert.throws(() => decimalToAtomic(value));
  }
});

test("allowlist is normalized, empty means all, tool maxPrice cannot raise global limit", () => {
  assert.deepEqual(normalizedCategories([" Search ", "search", "DATA"]), [
    "data",
    "search",
  ]);
  assert.doesNotThrow(() =>
    assertSpendingAllowed(limits, { amountAtomic: 1n, category: "" }, zero),
  );
  assert.doesNotThrow(() =>
    assertSpendingAllowed(
      { ...limits, allowedCategories: ["Search"] },
      { amountAtomic: 1n, category: " SEARCH " },
      zero,
    ),
  );
  assert.throws(
    () =>
      assertSpendingAllowed(
        { ...limits, allowedCategories: ["search"] },
        { amountAtomic: 1n, category: "other" },
        zero,
      ),
    (e) =>
      e instanceof SpendingLimitError && e.reason === "category_not_allowed",
  );
  assert.throws(
    () =>
      assertSpendingAllowed(
        limits,
        {
          amountAtomic: decimalToAtomic("0.11"),
          category: "search",
          maxPriceAtomic: decimalToAtomic("999"),
        },
        zero,
      ),
    (e) => e.reason === "max_per_call",
  );
  assert.throws(
    () =>
      assertSpendingAllowed(
        limits,
        {
          amountAtomic: decimalToAtomic("0.02"),
          category: "search",
          maxPriceAtomic: decimalToAtomic("0.01"),
        },
        zero,
      ),
    (e) => e.reason === "max_per_call",
  );
  assert.throws(() =>
    assertSpendingAllowed(
      limits,
      { amountAtomic: 1n, category: "search", maxPriceAtomic: 0n },
      zero,
    ),
  );
  assert.throws(() => normalizedCategories([" "]));
});

test("daily limit includes both confirmed and all outstanding atomic values", () => {
  const balances = {
    confirmedTodayAtomic: decimalToAtomic("0.8"),
    reservedAtomic: decimalToAtomic("0.1"),
  };
  assert.doesNotThrow(() =>
    assertSpendingAllowed(
      limits,
      { amountAtomic: decimalToAtomic("0.1"), category: "search" },
      balances,
    ),
  );
  assert.throws(
    () =>
      assertSpendingAllowed(
        limits,
        { amountAtomic: decimalToAtomic("0.1"), category: "search" },
        { ...balances, reservedAtomic: balances.reservedAtomic + 1n },
      ),
    (e) => e.reason === "daily_budget",
  );
  assert.throws(() =>
    assertSpendingAllowed(
      { ...limits, dailyBudget: "0" },
      { amountAtomic: 1n, category: "search" },
      zero,
    ),
  );
});

test("body fingerprint matches gateway canonical JSON; no values/accessors beyond bounded JSON", () => {
  assert.equal(
    fingerprintBody({ z: [1, true, null], a: { x: "hello" } }),
    createHash("sha256")
      .update('{"a":{"x":"hello"},"z":[1,true,null]}')
      .digest("hex"),
  );
  assert.equal(
    fingerprintBody({ b: 2, a: 1 }),
    fingerprintBody({ a: 1, b: 2 }),
  );
  assert.notEqual(fingerprintBody([1, 2]), fingerprintBody([2, 1]));
  const cycle = {};
  cycle.self = cycle;
  let depth = {};
  for (let i = 0; i < 34; i++) depth = { child: depth };
  const getter = {
    get secret() {
      assert.fail("must never invoke getters");
    },
  };
  for (const input of [
    cycle,
    depth,
    getter,
    new Date(),
    NaN,
    Infinity,
    undefined,
    1n,
    [undefined],
    Array(3),
    { private: "x".repeat(MAX_INPUT_BYTES) },
  ]) {
    assert.throws(() => fingerprintBody(input), /bounded JSON/);
  }
});
