# Week 3 live Testnet evidence — 2026-11-05

## Result

**Real stdio/payment loop passed. Headless model-client invocation is blocked by Claude Code login; Desktop UI is not validated.**

Observed 2026-11-05 **16:57:14–16:59:59 UTC**, run `a74e54f4-1003-484c-8c71-a632b7294fb4`, Node `24.22.1`, pnpm `12.16.1`.

The test used the actual MCP SDK `Client` + `StdioClientTransport` launching the built bridge executable, an independently started API at `http://localhost:3100`, the existing signed sample provider on a unique loopback port, real OZ Channels Testnet, and public Stellar Testnet RPC. No in-memory transport or fake payment network was used for these observations.

| Check | Observed result |
| --- | --- |
| Provider onboarding | Real SEP-10 challenge verification/signing/login with the configured provider key; unique domain verification; two new Active services and one Draft control |
| Bridge setup | Existing funded payer imported through an owned 0600 file; re-init preserved configuration/identity; temporary import file removed |
| MCP initialization | Exactly `search_services`, `get_service`, `call_service`, `wallet_status`; public address/balance matched imported payer |
| Discovery | MCP search/detail, REST, category count, OpenAPI, Bazaar and decoded 402 agreed; provider price 0.01 + fee 0.001 = **0.0110000 USDC** |
| Active-only catalog | Two Active run services listed; Draft absent from search/categories/OpenAPI/Bazaar; Draft detail returned 404 |
| Independent policy blocks | Max-per-call, daily budget and category each rejected before any new durable signing intent/reservation; unchanged request rows, zero provider forwards and zero payer debit |
| Paid echo | `success`, `charged:true`, matching echoed input; exactly one signed provider invocation; DB `SETTLED` (3), reconciliation `MATCHED` (1); RPC transaction `SUCCESS` |
| Recovery | Original reservation recovered the same cached result/request; no second signing intent, request row, provider forward or debit |
| Provider 503 | Signed failure service returned 503; gateway/bridge reported `not_charged`, `charged:false`; DB `PROVIDER_FAILED` (4), provider status 503; reservation released |
| Spending history | Two signed authorizations totaling **0.0220000 USDC**; confirmed debit **0.0110000 USDC**; unresolved reserved amount **0.0000000** |
| Cleanup | Only the three run-created services returned to Draft; API/provider/bridge/agent children stopped; no listener remained on port 3100 |

The no-signature checks use the real durable ledger's signing-intent invariant: signing cannot begin without that persisted marker. They also compare DB admissions, actual provider invocation counters and live payer balance. No test-only signer was substituted.

## Public payment evidence

- Payer: `GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN`
- Balance before: **77.5535875 USDC**
- Balance after success, recovery and provider failure: **77.5425875 USDC**
- Delta: **0.0110000 USDC**, exactly the fee-inclusive successful call
- Settled request: `839e7b91-1fde-413e-bf9f-536b8d9e0fb7`
- Original reservation: `c2b905e5-9f0a-476a-ade3-7d40082e9f39`
- Transaction: [`f311419b2d3cd56c4ed2ffd706147d899cf9eff15c89f7ffffe1a7876dbdede3`](https://stellar.expert/explorer/testnet/tx/f311419b2d3cd56c4ed2ffd706147d899cf9eff15c89f7ffffe1a7876dbdede3)
- Failed-provider request: `20557865-72b7-4770-a42e-d5848ecf2d48`

The transaction was checked through live Testnet RPC. The Stellar Expert link is supplied for independent inspection; this is not a claim that its browser UI was exercised.

Created service IDs, all left **Draft**:

- Echo: `7a95a2f2-3d2b-493e-b734-7b07b46ee660`
- Failure: `25a6663c-da42-4aa0-8d61-1611feb5a804`
- Draft control: `ab809ca4-3413-4d7a-ba9f-775559a817d4`

Domain `2e1f41fa-05a5-4717-be6b-582372274b92` and request/payment history remain. The successful payment's provider liability is preserved; no payout or history deletion was performed.

## Headless client blocker

Claude Code **2.1.215** was actually launched with `-p`, an isolated MCP JSON configuration, `--strict-mcp-config`, no built-in tools (`--tools ''`), only the three read-only bridge tools allowed, `call_service` denied, `dontAsk` permissions, hooks/skills/Chrome disabled, no session persistence, and a **$0.50 model-call budget / 120-second deadline**. The bridge's payment limits were first set to **zero** without resetting its ledger.

Observed: process exit **1**, authentication-required / **not logged in** response, **zero tool invocations/results**. Therefore an SDK stdio integration is proven, but a Claude Code model-driven tool invocation is **blocked**, not passed. No agent was given shell/file tools or backend secrets. Cursor was present, but its available CLI advertised unrestricted print-mode tools; it was not launched as a less-restricted substitute. No real Claude Desktop/Cursor configuration was changed, and no Desktop UI validation is claimed.

## Reproduction

Prerequisites: Node 24, pnpm 12.16.1, already migrated local Postgres/Redis, and the existing private `backend/.env` with Testnet payer/provider/SEP-10/gateway/OZ Channels configuration. The funded payer needs at least 0.05 USDC. The test expects a 10% fee and refuses mainnet/nonlocal database settings. Do not use the payer concurrently, and leave port **3100** unused. Existing ports 3000/3001 are not stopped or modified.

From repository root:

```sh
pnpm --filter @zennomi/steai-provider-kit build
pnpm --filter @steai/backend build
pnpm --filter @zennomi/steai-wallet-bridge build
pnpm --filter @zennomi/steai-wallet-bridge testnet:smoke --live-testnet --claude
```

The live execution used the equivalent direct command:

```sh
node packages/wallet-bridge/scripts/week3-smoke.mjs --live-testnet --claude
```

Omit `--claude` to run only the deterministic real-stdio/payment cases. Without `--live-testnet`, the script only prints help. It is **not** part of `test`, CI, or package publication. It reuses the backend's built sample-provider implementation and the production bridge; no dependencies or duplicate payment/signing implementation were added.

The driver starts its own API with `APP_PORT=3100`, matching `APP_URL`, `PAYOUT_ENABLED=false`, and local insecure-provider URLs enabled. It starts no recovery worker because this run settled synchronously. Only newly created services are patched during cleanup; database access by the observer is read-only. This verifies settled-result recovery, **not** an injected ambiguous-settlement/worker scenario.

Each paid tool call is limited to 0.011 USDC; the two calls authorize at most 0.022 USDC, well below the 1-USDC run cap. The initial bridge daily budget is 0.05. Never rerun a new paid call to resolve an uncertain outcome: preserve the original home/reservation and recover it. No ledger is reset or deleted to free budget.

## Private evidence and safety

The driver printed an OS-temporary canonical directory containing its private report/home/logs. For this run the directory basename is `steai-week3-tHbeVN`, with `report.json` and `bridge/` inside. The full local path is retained in the execution output, not needed by other machines. Permissions were separately verified: directory/home **0700**, report/key/config/ledger **0600**.

Backend `.env` was parsed only inside the observer process. Only the payer seed was extracted to the 0600 import file; it was never passed as a CLI argument or bridge environment variable. Bridge and headless processes received an allowlisted host environment, not backend credentials. Private reports/logs/wallet/replay files remain outside Git. The retained successful-run home has zero payment caps and intact history.

No mainnet transactions, payouts, database resets, dependency changes, root/CI edits, commits, publication, browser changes, or host client-config changes were made by this verification task.

## Automation and verification files

- `packages/wallet-bridge/scripts/week3-smoke.mjs` — opt-in live driver and sanitized evidence writer
- `packages/wallet-bridge/package.json` — `testnet:smoke`, script formatting included in `lint:ci`
- `packages/wallet-bridge/README.md` — safe reproduction and evidence link
- `docs/week-3-live-evidence.md` — this record

No live-only bridge defect was encountered; production source changes/regression fixes were unnecessary. After the live run, only report wording/auth-blocker classification and documentation were refined; no additional paid run was made.

Package verification passed: `typecheck`, `lint:ci`, **140/140 tests**, and `build`; non-opt-in smoke help also passed. Existing tests cover temporary client-config merging without touching host settings. Browser checks and the parent's final step-18 decision remain separate; this record does not mark that step complete.
