import type { BridgeConfig } from "./config.js";
import { BridgeError } from "./safe-files.js";

export const MAX_ATOMIC_AMOUNT = 9_223_372_036_854_775_807n;
const SCALE = 10_000_000n;
export type SpendingLimits = BridgeConfig["limits"];

/** Never parse monetary values with Number/parseFloat, including caller-supplied caps. */
export function decimalToAtomic(value: string, allowZero = false): bigint {
  if (
    typeof value !== "string" ||
    value.length > 24 ||
    !/^(0|[1-9]\d*)(\.\d{1,7})?$/.test(value)
  ) {
    throw new BridgeError(
      "Invalid USDC amount: use a decimal string with at most seven places.",
    );
  }
  const [whole, fraction = ""] = value.split(".");
  const amount = BigInt(whole) * SCALE + BigInt(fraction.padEnd(7, "0"));
  if ((!allowZero && amount === 0n) || amount > MAX_ATOMIC_AMOUNT) {
    throw new BridgeError(
      "USDC amount must be positive and within the supported atomic range.",
    );
  }
  return amount;
}

export function atomicToDecimal(value: bigint): string {
  if (typeof value !== "bigint" || value < 0n)
    throw new BridgeError("Invalid atomic total.");
  return `${value / SCALE}.${(value % SCALE).toString().padStart(7, "0")}`;
}

export function normalizeCategory(value: string): string {
  if (
    typeof value !== "string" ||
    value.length > 50 ||
    /[\x00-\x1f\x7f]/.test(value)
  ) {
    throw new BridgeError("Invalid category.");
  }
  return value.trim().toLowerCase();
}

export function normalizedCategories(values: string[]): string[] {
  if (!Array.isArray(values) || values.length > 100)
    throw new BridgeError("Invalid category allowlist.");
  const categories = values.map(normalizeCategory);
  if (categories.some((category) => !category))
    throw new BridgeError("Invalid category allowlist.");
  return [...new Set(categories)].sort();
}

export type LimitReason =
  "category_not_allowed" | "max_per_call" | "daily_budget";
export class SpendingLimitError extends BridgeError {
  constructor(readonly reason: LimitReason) {
    super(
      {
        category_not_allowed: "Blocked by category allowlist.",
        max_per_call: "Blocked by maximum price per call.",
        daily_budget:
          "Blocked by daily budget (including all unresolved reservations).",
      }[reason],
    );
  }
}

/** Balances include every unresolved reservation, not only those created today. */
export function assertSpendingAllowed(
  limits: SpendingLimits,
  call: { amountAtomic: bigint; category: string; maxPriceAtomic?: bigint },
  balances: { confirmedTodayAtomic: bigint; reservedAtomic: bigint },
): void {
  const globalCap = decimalToAtomic(limits.maxPerCall, true);
  const dailyCap = decimalToAtomic(limits.dailyBudget, true);
  const category = normalizeCategory(call.category);
  const allowed = normalizedCategories(limits.allowedCategories);
  if (
    call.amountAtomic <= 0n ||
    call.amountAtomic > MAX_ATOMIC_AMOUNT ||
    balances.confirmedTodayAtomic < 0n ||
    balances.reservedAtomic < 0n ||
    (call.maxPriceAtomic !== undefined &&
      (call.maxPriceAtomic < 0n || call.maxPriceAtomic > MAX_ATOMIC_AMOUNT))
  ) {
    throw new BridgeError("Invalid spending amount or balance.");
  }
  if (allowed.length && !allowed.includes(category))
    throw new SpendingLimitError("category_not_allowed");
  const cap =
    call.maxPriceAtomic === undefined || globalCap < call.maxPriceAtomic
      ? globalCap
      : call.maxPriceAtomic;
  if (call.amountAtomic > cap) throw new SpendingLimitError("max_per_call");
  if (
    balances.confirmedTodayAtomic +
      balances.reservedAtomic +
      call.amountAtomic >
    dailyCap
  ) {
    throw new SpendingLimitError("daily_budget");
  }
}
