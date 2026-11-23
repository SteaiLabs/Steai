# Agent developer onboarding guide (Stellar Testnet)

Give your agent one Testnet wallet and pay per successful request for every service in the catalog. Web version: <https://steai.zenno.moe/docs/agents>.

> Testnet only. Never import a valuable or mainnet seed.

## 1. One command: wallet + MCP setup (Claude Desktop / Cursor)

Requires Node.js 24+.

```sh
# Claude Desktop
npx -y @zennomi/steai-wallet-bridge@0.1.0 init \
  --gateway https://api-steai.zenno.moe --client claude \
  --max-per-call 0.05 --daily-budget 0.50

# Cursor: same command with --client cursor   (preview only: --client print)
```

`init` creates a private wallet in `~/.steai` (0700; key/config/ledger 0600), funds it with XLM from Friendbot, adds the USDC trustline and merges an `mcpServers.steai` entry (with a backup) into:

- Claude Desktop — macOS `~/Library/Application Support/Claude/claude_desktop_config.json`, Windows `%APPDATA%\Claude\claude_desktop_config.json`
- Cursor — `~/.cursor/mcp.json`

```json
{
  "mcpServers": {
    "steai": {
      "command": "npx",
      "args": ["-y", "@zennomi/steai-wallet-bridge@0.1.0", "serve"],
      "env": { "STEAI_HOME": "/Users/you/.steai" }
    }
  }
}
```

Restart the client after init. If the client cannot find `npx` (GUI apps may not load your shell `PATH`), replace `"npx"` with its absolute path (`which npx`).

> Before the npm package is published (see [publishing guide](publishing.md)), run from a checkout: `pnpm install && pnpm --filter @zennomi/steai-wallet-bridge build && pnpm --filter @zennomi/steai-wallet-bridge exec node dist/cli.js init --gateway https://api-steai.zenno.moe --client print`, then use the printed absolute paths.

## 2. Test funds

- **USDC:** <https://faucet.circle.com/> → Stellar Testnet → paste the address printed by `init` (or `npx -y @zennomi/steai-wallet-bridge@0.1.0 status`).
- **Beta testers:** ask the team for a few test USDC; operators send them with `pnpm --filter @steai/backend testnet:fund-usdc --to G… --amount 1` (max 5 USDC per run).
- **XLM:** only needed for the trustline, already handled by Friendbot. Payments are fee-sponsored.

## 3. Use it

Ask the agent, for example:

- "Search STEAI services for an LLM."
- "Show details of `llm-chat`."
- "Call `llm-chat` with prompt 'Explain x402 in one sentence' and maxTokens 80."
- "Call `demo-provider-outage`" — shows that a failed provider is **not charged**.

Tools: `search_services`, `get_service`, `call_service`, `wallet_status`. Every successful result includes the amount and a Stellar Expert transaction link.

### Sample services on the public gateway

| Slug | Category | Total price | What it does |
| --- | --- | --- | --- |
| `demo-echo` | demo | 0.011 USDC | Returns your JSON input |
| `llm-chat` | llm | 0.022 USDC | One OpenAI-compatible chat completion (≤ 4 000-char prompt, ≤ 512 tokens, daily demo quota) |
| `image-generation` | image | 0.055 USDC | One real PNG from a prompt; download `image.url` within 24 h. Anyone with the link can view it. |
| `demo-provider-outage` | demo | 0.011 USDC | Always fails → `not_charged` |

## 4. Spending limits

```sh
npx -y @zennomi/steai-wallet-bridge@0.1.0 status
npx -y @zennomi/steai-wallet-bridge@0.1.0 limits --max-per-call 0.03 --daily-budget 0.20 --categories llm,demo
npx -y @zennomi/steai-wallet-bridge@0.1.0 limits --categories ''   # allow all
```

Limits use the fee-inclusive total. The daily budget (UTC) counts confirmed spend **plus every unresolved reservation**. Blocked calls never sign a payment. Limits are local software policy, not on-chain protection.

## 5. Pending results: recover, never pay again

If `call_service` returns `pending`, call it again with only `{ "reservationId": "<same id>" }` (add the original `input` if `needsInputForReplay` is true). Never retry with a new `{slug, input}` call. `status` lists pending reservation IDs if a response was lost.

## 6. Custom agents (no MCP)

Any framework can pay over plain HTTP with x402:

```ts
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { createEd25519Signer, ExactStellarScheme } from "@x402/stellar";

const paidFetch = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{
    network: "stellar:testnet",
    client: new ExactStellarScheme(createEd25519Signer(process.env.PAYER_SECRET_KEY!, "stellar:testnet"),
      { url: "https://soroban-testnet.stellar.org" }),
  }],
});

const response = await paidFetch("https://api-steai.zenno.moe/v1/gateway/services/llm-chat/call", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Idempotency-Key": "my-call-1",                  // retry safely with the same key
    "X-Steai-Result-Token": process.env.RESULT_TOKEN!, // 32 random bytes, base64url
  },
  body: JSON.stringify({ prompt: "Hello", maxTokens: 50 }),
});
// 200 → result + PAYMENT-RESPONSE header (tx); 424 → provider failed, not charged; 202 → pending
```

Repeating the call with the same key, token and body returns the stored result (`X-Steai-Idempotent-Replay: true`) without a second charge. `GET /v1/gateway/requests/:requestId` (with the result token) reports `charged` and the transaction. Discovery for frameworks: [OpenAPI](https://api-steai.zenno.moe/v1/catalog/openapi.json), [x402 Bazaar](https://api-steai.zenno.moe/discovery/resources), `GET /v1/services?q=&category=`.

The Service Explorer (*Custom agent* tab on each service) generates a complete TypeScript example. Custom scripts do not get the bridge's durable ledger and budgets: implement your own policy before letting them spend autonomously.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Tools not visible | Restart the client fully; check `npx` is on its PATH; check the `steai` entry and `STEAI_HOME`. |
| `Blocked by …` | Expected policy block. Inspect `status`, raise limits deliberately, or fund USDC. |
| `insufficient balance` / payment failure | Fund Testnet USDC (step 2). |
| `pending` | Recover with the same reservationId (step 5). |
