const SCALE = BigInt(10_000_000);

function formatAtomic(amount: bigint): string {
  const fraction = (amount % SCALE).toString().padStart(7, "0").replace(/0+$/, "");
  return (amount / SCALE).toString() + (fraction ? "." + fraction : "");
}

/** Matches the gateway's seven-decimal USDC amounts and ceiling fee rounding. */
export function previewPrice(value: string, feeBps: number) {
  if (
    value.length > 32 ||
    !/^\d+(\.\d{1,7})?$/.test(value) ||
    !Number.isSafeInteger(feeBps) ||
    feeBps < 0
  )
    return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = BigInt(whole + fraction.padEnd(7, "0"));
  if (amount <= BigInt(0)) return null;
  const fee = (amount * BigInt(feeBps) + BigInt(9_999)) / BigInt(10_000);
  return { price: formatAtomic(amount), fee: formatAtomic(fee), total: formatAtomic(amount + fee) };
}
