export function quoteShell(value: string): string {
  return `'${value.replaceAll("'", "'\"'\"'")}'`;
}

/** Version-pinned published wallet bridge; keep in sync with packages/wallet-bridge. */
export const BRIDGE_PACKAGE = "@zennomi/steai-wallet-bridge@0.1.0";

/** `npx` invocation of a bridge CLI subcommand. */
export function bridgeCli(args: string): string {
  return `npx -y ${BRIDGE_PACKAGE} ${args}`;
}

export function bridgeCommand(gateway: string, client: "claude" | "cursor" | "print"): string {
  return bridgeCli(
    `init --gateway ${quoteShell(gateway)} --client ${client} --max-per-call 0.05 --daily-budget 0.50`
  );
}

export const bridgeConfig = JSON.stringify(
  {
    mcpServers: {
      steai: {
        command: "npx",
        args: ["-y", BRIDGE_PACKAGE, "serve"],
        env: { STEAI_HOME: "/Users/you/.steai" }
      }
    }
  },
  null,
  2
);

/** Fallback for contributors running the bridge from a repository checkout. */
export const checkoutBridgeCommands = `pnpm install
pnpm --filter @zennomi/steai-wallet-bridge build
pnpm --filter @zennomi/steai-wallet-bridge exec node dist/cli.js init --client print`;

export function customAgentCode(gateway: string, slug: string): string {
  const literal = (value: string): string =>
    JSON.stringify(value).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");

  return `import { readFile } from "node:fs/promises";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { createEd25519Signer, ExactStellarScheme } from "@x402/stellar";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error("Missing " + name);
  return value;
}

const gateway = new URL(${literal(gateway)});
const slug = ${literal(slug)};
const callUrl = new URL(
  "/v1/gateway/services/" + encodeURIComponent(slug) + "/call", gateway
);
const token = required("STEAI_RESULT_TOKEN");
const key = required("STEAI_IDEMPOTENCY_KEY");
if (!/^[A-Za-z0-9_-]{43}$/.test(token) ||
    Buffer.from(token, "base64url").toString("base64url") !== token) {
  throw new Error("Use canonical base64url of 32 random bytes for the result token");
}
if (!/^[\\x21-\\x7e]{1,100}$/.test(key)) throw new Error("Invalid idempotency key");
const body = await readFile(required("STEAI_INPUT_FILE"), "utf8");
JSON.parse(body);
const signer = createEd25519Signer(required("PAYER_SECRET_KEY"), "stellar:testnet");
const paidFetch = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{
    network: "stellar:testnet",
    client: new ExactStellarScheme(signer, { url: "https://soroban-testnet.stellar.org" })
  }]
});

/** Run once for a new purchase. Never automatically retry an uncertain payment. */
async function purchase(): Promise<void> {
  const response = await paidFetch(callUrl, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
    headers: {
      "Content-Type": "application/json",
      "X-Steai-Result-Token": token,
      "Idempotency-Key": key
    },
    body
  });
  const requestId = response.headers.get("X-Steai-Request-Id");
  console.log("Retain request ID:", requestId);
  if (response.status === 202) {
    console.log("Pending / charge unknown. Use status lookup; do not pay again.");
    return;
  }
  if (response.status !== 200) {
    throw new Error("HTTP " + response.status + "; inspect status before any retry");
  }
  console.log(await response.json());
}

/** Plain fetch only: recovery must not create another payment authorization. */
async function status(requestId: string): Promise<void> {
  const url = new URL("/v1/gateway/requests/" + encodeURIComponent(requestId), gateway);
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: { "X-Steai-Result-Token": token }
  });
  if (!response.ok) throw new Error("Status unavailable; do not infer no charge");
  console.log(await response.json());
}

const requestId = process.env.STEAI_REQUEST_ID;
try {
  if (requestId) await status(requestId);
  else await purchase();
} catch {
  console.error("Outcome may be unknown. Preserve input, token, key and request ID. Do not pay again.");
  process.exitCode = 1;
}`;
}
