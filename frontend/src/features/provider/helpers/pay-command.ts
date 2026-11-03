/** Quote each POSIX-shell argument, including apostrophes and shell metacharacters in JSON. */
function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

export function buildPayCommand(slug: string, inputFormat: Record<string, unknown>): string {
  const args = [shellQuote(slug)];
  if (Object.keys(inputFormat).length) args.push(shellQuote(JSON.stringify(inputFormat)));
  return "pnpm --filter @steai/backend x402:pay " + args.join(" ");
}
