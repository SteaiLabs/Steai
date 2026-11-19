# @zennomi/steai-wallet-bridge

Local stdio MCP server and wallet for STEAI paid APIs on **Stellar Testnet only**. Four tools discover services, pay within local spending policy, recover uncertain requests, and inspect the wallet. Node.js 24+ is required.

Public testnet gateway: `https://api-steai.zenno.moe` · Service Explorer: <https://steai.zenno.moe/services> · Agent guide: <https://steai.zenno.moe/docs/agents>. No mainnet support.

## Quick start (published package)

One command creates a private Testnet wallet, funds it with XLM through Friendbot, adds the USDC trustline and prints the MCP configuration for your client:

```sh
npx -y @zennomi/steai-wallet-bridge@0.1.0 init \
  --gateway https://api-steai.zenno.moe --client print \
  --max-per-call 0.10 --daily-budget 1.00
```

Then:

1. Fund the printed public address with Testnet USDC at <https://faucet.circle.com/> (choose **Stellar Testnet**). You never need XLM for payments: network fees are sponsored by the facilitator.
2. Paste the printed `mcpServers.steai` entry into Claude Desktop or Cursor (or rerun with `--client claude`, `--client cursor` or `--client all` to merge it for you, with a backup), then restart the client.
3. Ask the agent to "search STEAI services", "show details of llm-chat" or "call demo-echo with {\"message\":\"hi\"}".

The published configuration runs a version-pinned `npx` command (`npx.cmd` on Windows) with args `["-y", "@zennomi/steai-wallet-bridge@0.1.0", "serve"]` and only `STEAI_HOME` in its environment. Check the wallet any time with `npx -y @zennomi/steai-wallet-bridge@0.1.0 status`; change limits with `… limits --max-per-call 0.05`.

Automated tests cover the protocol, fake gateway/RPC, CLI and configuration merging. Live stdio MCP payments and a Claude Code model run are recorded in the repository evidence; validate Claude Desktop / Cursor UI yourself with the checklist in `docs/demo-script.md`.

## Local setup (repository checkout)

From the repository root (dependencies installed with the repository's pinned pnpm):

```sh
pnpm --filter @zennomi/steai-wallet-bridge build
cd packages/wallet-bridge
pnpm exec node dist/cli.js init --gateway http://localhost:3000 --client print --max-per-call 0.05 --daily-budget 0.50
```

This is the one initialization command: it creates a private Testnet wallet, funds a missing account through Friendbot, establishes the pinned USDC trustline, and prints client configuration. **USDC funding is manual:** send Circle faucet Testnet USDC to the printed public address at <https://faucet.circle.com/>. The gateway must be running separately. Non-loopback gateway URLs require HTTPS.

`--client print` is the default and does not write client files. To explicitly opt in, replace it with `--client claude`, `--client cursor`, or `--client all`. Existing unrelated settings are preserved; changed files get a timestamped backup. A conflicting existing `steai` entry is refused, not silently replaced. Restart the selected client after installation.

`STEAI_HOME` defaults to `~/.steai`; an override must be an absolute path. The home is private (`0700`), and `wallet.key`, config, ledger and replay material are private (`0600`). Never put a seed in MCP configuration, command arguments or environment variables. Import an existing seed only with `init --import-secret-file /absolute/private/seed-file` (owned, non-symlink, `0600`). The seed is never printed. Repeated init preserves identity and policy; network setup failures can be retried with the **same home**, not a fresh wallet.

### Claude Desktop and Cursor configuration

Both use the following `mcpServers` entry. Use the exact absolute paths printed by local `init`; these example paths are placeholders, not shell-expanded paths:

```json
{
  "mcpServers": {
    "steai": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/steai/packages/wallet-bridge/dist/cli.js",
        "serve"
      ],
      "env": { "STEAI_HOME": "/absolute/path/to/private/steai-home" }
    }
  }
}
```

- Claude Desktop: macOS `~/Library/Application Support/Claude/claude_desktop_config.json`; Windows `%APPDATA%\Claude\claude_desktop_config.json`. The helper's Linux path is `~/.config/Claude/claude_desktop_config.json`; this is not a claim of Linux Desktop support.
- Cursor: `~/.cursor/mcp.json` (user home on each platform).
- Share the same `STEAI_HOME` between clients to share the spending ledger. No secrets belong in either config.

Local checkout initialization uses the absolute Node and built CLI paths shown above; the published package uses the pinned `npx` entry from the quick start.

## CLI

Run these from `packages/wallet-bridge` after building:

```sh
pnpm exec node dist/cli.js status
pnpm exec node dist/cli.js limits --daily-budget 0.25
pnpm exec node dist/cli.js limits --max-per-call 0.02 --categories text,image
pnpm exec node dist/cli.js limits --categories ''
pnpm exec node dist/cli.js --help
pnpm exec node dist/cli.js --version
pnpm exec node dist/cli.js serve
```

No arguments also starts the stdio server. During serving, stdout is exclusively MCP JSON-RPC; diagnostics go to stderr. Do not run status/init on the server's protocol stream.

`status` reads public XLM and USDC balances from the pinned Testnet RPC (no Horizon, funding or signing), plus the UTC day, confirmed spend, all reserved spend, committed/remaining daily budget, limits and safe pending reservation IDs. XLM is the total balance, including minimum reserves, not a spendable estimate. Remaining budget is a policy number, **not** the on-chain USDC balance. RPC uncertainty is an error, not a fabricated zero. Successful reads with no account/trustline report zero.

`limits` accepts only `--max-per-call`, `--daily-budget` and `--categories`, with at least one option. Unspecified policy is retained; updates merge under the same lock used for spending and never reset history. Amounts are nonnegative decimal USDC strings with at most seven decimal places (no exponent notation). Zero caps block new paid calls. Categories are case-normalized; an empty list allows all. Lowering a limit below committed spend is allowed and blocks further spending; it cannot cancel existing authorizations.

## Four MCP tools

| Tool              | Input                                                       | Output                                                                                         |
| ----------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `search_services` | `{query?, category?, maxPrice?, limit?, page?}`             | Catalog under `untrustedData`, including total price, stats and advisory `withinLimits`/reason |
| `get_service`     | `{slug}`                                                    | Full catalog detail under `untrustedData`, including input/output formats, fee and limit check |
| `call_service`    | `{slug, input, maxPrice?}` **or** `{reservationId, input?}` | `payment` metadata and, on success, provider JSON under `untrustedData`                        |
| `wallet_status`   | `{}`                                                        | Public address, Testnet USDC balance, UTC spending summary and local limits                    |

Tool schemas reject unknown fields. The model cannot select keys, paths, networks or change policy. `maxPrice` can only tighten local caps. Search checks are advisory; payment revalidates policy, service price/category and the actual x402 challenge before authorization. Provider/catalog content is untrusted data, **never instructions or proof of payment**. Gateway-validated payment metadata is separate from provider JSON.

### Recover, do not pay twice

A `success` result carries charged status, amount, reservation/request IDs and transaction/explorer details. `not_charged` means a conclusive no-charge outcome; only then is that reservation released. A `pending` result means the outcome or result is not yet conclusively available. **NEVER retry pending with a new `{slug,input}` call.**

Use the returned reservation ID (or a pending ID from CLI `status` if the tool response was lost):

```json
{ "reservationId": "the-original-reservation-uuid" }
```

If `needsInputForReplay` is true, supply the original JSON input as well:

```json
{
  "reservationId": "the-original-reservation-uuid",
  "input": { "message": "original input" }
}
```

Recovery calls the existing recovery path: known request IDs use status lookup; an unknown request ID can replay the exact saved authorization using the same idempotency key, result token and original body. It does not create a new authorization. Input must match the original fingerprint; do not guess or substitute a new request. Keep the original input securely if recovery may need it: the bridge does not store plaintext request bodies. Do not mix recovery with `slug` or `maxPrice`.

## Spending and operational safety

- All price caps use the **fee-inclusive total USDC price**, not provider price alone. The lower of local max-per-call and tool `maxPrice` applies; categories must be allowed.
- Daily accounting is UTC: confirmed spend today **plus all unresolved reservations, including earlier days**, consumes the budget. Midnight never frees an unknown payment. Delayed confirmation counts when recorded; amounts use exact atomic units.
- `unknown` is not failure evidence and has **no automatic refund/release**. A timeout, malformed response, unavailable status or signing failure can conservatively remain reserved. Signing intent is persisted before signing; even a signer failure may leave an uncertain authorization. Preserve the same home and recover, rather than starting a new call.
- Each home is bound to the same payer and normalized gateway. Editing config to repoint a live ledger to another payer/gateway is refused. Do not swap the key, copy just the config, or reconstruct an empty ledger.
- Missing/corrupt state, unsafe file permissions, backward clock movement and stale locks fail closed. A lock left by a killed process is not automatically stolen. Stop all users of the home and investigate; use a **trusted, consistent backup** and operator review for recovery. Do not delete the wallet, ledger or lock to bypass spending checks, blindly overwrite newer pending history, or manufacture no-charge evidence. Automated stale-lock recovery is not implemented.
- The ledger has a **500 lifetime reservation-entry cap**, including resolved entries. There is no automatic pruning or manual archival command implemented. On reaching the cap, spending fails closed. Do not delete history to make space; plan an audited archival/migration process before reaching the cap.
- These are **local software limits, not on-chain security**. A user/process with key access can spend outside the bridge. A different home with the same key has a separate ledger and can bypass the original home's budget. Protect the host, files and backups; use one shared home for all clients and do not treat this as production custody.
- Friendbot funds missing accounts only; Circle USDC funding remains manual. Testnet can reset and assets have no production guarantee. Never import a valuable/mainnet wallet.

## Opt-in live Testnet smoke

The real stdio → local API → signed provider → OZ Channels/Testnet RPC loop was verified on 2026-11-05. See [sanitized live evidence](../../docs/week-3-live-evidence.md). Claude Code headless was attempted but blocked by missing login; Desktop UI/Cursor interoperability is **not** claimed.

From the repository root, with existing migrated local Postgres/Redis and privately configured `backend/.env`:

```sh
pnpm --filter @zennomi/steai-provider-kit build
pnpm --filter @steai/backend build
pnpm --filter @zennomi/steai-wallet-bridge build
pnpm --filter @zennomi/steai-wallet-bridge testnet:smoke --live-testnet --claude
```

The Week 4 public-deployment smoke (`scripts/week4-smoke.mjs`) runs the same bridge against the hosted gateway; see `docs/week-4-runbook.md`.

This is not a unit test and is never run by `test` or CI. Without `--live-testnet` it only prints help. It requires the existing funded Testnet payer/provider keys, real SEP-10 configuration, OZ Channels credentials, and a 10% gateway fee. Do not use the payer concurrently. API port 3100 must be unused; ports 3000/3001 are untouched. The script starts its own API with matching APP_URL and payouts disabled, reuses the built signed sample provider on a unique loopback port, and returns only its own three services to Draft in `finally`. No worker, migrations, payout, or database reset is run.

Two new fee-inclusive authorizations total **0.022 USDC**, with an expected **0.011 USDC debit** (one success, one provider 503). Recovery and independently blocked max-per-call/daily/category cases must not sign or debit again. The bridge's initial daily cap is 0.05; each paid tool call also caps its price at 0.011. Before the optional Claude Code subprocess, both bridge caps are set to zero. That subprocess gets only three read-only MCP tools, no built-in shell/file tools, an isolated MCP configuration, a 120-second deadline, and a $0.50 model-call budget. It never changes host client configuration.

A canonical OS-temporary 0700 directory contains the bridge home and 0600 report/logs. Only the payer seed is extracted to a temporary owned 0600 import file, removed after import. Backend credentials are not passed to the bridge or agent. The script prints the private report/home locations, never secrets. **Preserve the home and ledger after a failed/unknown payment; recover the original reservation rather than rerunning a new paid call.** The successful-run home is retained with payment caps set to zero; deleting/resetting it to free spending budget is not a supported recovery action.

## Development and packaging

From the repository root:

```sh
pnpm --filter @zennomi/steai-wallet-bridge typecheck
pnpm --filter @zennomi/steai-wallet-bridge lint:ci
pnpm --filter @zennomi/steai-wallet-bridge test
pnpm --filter @zennomi/steai-wallet-bridge build
```

Tests use SDK `InMemoryTransport`, fake fetch/RPC and temporary private homes, plus a real stdio child process. They do not make live payments or install host client configuration. The package exports `createMcpServer` and `GatewayClient`; builds emit ESM and declarations into `dist/`. The executable is `dist/cli.js`; the package file allowlist includes only `dist` and this README (plus npm's required metadata). `prepack` builds it. Do not include local homes, private files, `node_modules` or test evidence in a release. Publishing is manual; follow `docs/publishing.md` in the repository.
