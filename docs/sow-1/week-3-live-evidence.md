# Week 3 live Testnet evidence — 2026-12-08

## Result

**Real stdio/payment loop passed. Headless model-client invocation is blocked by Claude Code login; Desktop UI is not validated.**

Observed 2026-12-08 **04:04:21–04:04:58 UTC**, run `3e038baa-0fc7-4319-b45a-38b63a370678`, Node `24.22.1`, pnpm `12.16.1`.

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

- Payer: `GAC3BDFICYGIUMIVPP2PDTPYSFIO7NGXCV5MRH7SGD3G7HBKMP4PHB2M`
- Balance before: **21.9089000 USDC**
- Balance after success, recovery and provider failure: **21.8979000 USDC**
- Delta: **0.0110000 USDC**, exactly the fee-inclusive successful call
- Settled request: `d84bac98-6a63-44bf-a15e-015676abacca`
- Original reservation: `b3e6a157-de4c-449c-a6c1-62d17147fbb2`
- Transaction: [`5ae050701ef78dee3063fae77702ab320e174335635fffc7c6a7ed73b3277308`](https://stellar.expert/explorer/testnet/tx/5ae050701ef78dee3063fae77702ab320e174335635fffc7c6a7ed73b3277308)
- Failed-provider request: `0505a5d1-c8ce-4b48-9a3d-f3f55a08083f`

The transaction was checked through live Testnet RPC. The Stellar Expert link is supplied for independent inspection; this is not a claim that its browser UI was exercised.

Created service IDs, all left **Draft**:

- Echo: `5e7752ec-ea60-4251-99de-78c815fbb61d`
- Failure: `7211a4ed-f3cf-4924-8496-65ad5c554649`
- Draft control: `86d28573-a1a3-4000-94ed-f2e527c499d6`

Domain `98aee8c0-123e-4ed8-8bd9-eceb3f9321d2` and request/payment history remain. The successful payment's provider liability is preserved; no payout or history deletion was performed.

## Headless client blocker

Claude Code **2.1.337** was actually launched with `-p`, an isolated MCP JSON configuration, `--strict-mcp-config`, no built-in tools (`--tools ''`), only the three read-only bridge tools allowed, `call_service` denied, `dontAsk` permissions, hooks/skills/Chrome disabled, no session persistence, and a **$0.50 model-call budget / 120-second deadline**. The bridge's payment limits were first set to **zero** without resetting its ledger.

Observed: process exit **1**, authentication-required / **not logged in** response, **zero tool invocations/results**. Therefore an SDK stdio integration is proven, but a Claude Code model-driven tool invocation is **blocked**, not passed. The driver passes an empty `--setting-sources`, so the CLI did not load the user's login. No agent was given shell/file tools or backend secrets. No real Claude Desktop/Cursor configuration was changed, and no Desktop UI validation is claimed. The model-driven run with user settings is recorded separately in [week-3-model-evidence.md](week-3-model-evidence.md).

## Reproduction

Prerequisites: Node 24, pnpm 12.16.1, already migrated local Postgres/Redis, and the existing private `backend/.env` with Testnet payer/provider/SEP-10/gateway/OZ Channels configuration. The funded payer needs at least 0.05 USDC. The test expects a 10% fee and refuses mainnet/nonlocal database settings. Do not use the payer concurrently, and leave port **3100** unused. Existing ports 3000/3001 are not stopped or modified.

From repository root:

```sh
pnpm --filter @zennomi/steai-provider-kit build
pnpm --filter @steai/backend build
pnpm --filter steai-wallet-bridge build
pnpm --filter steai-wallet-bridge testnet:smoke --live-testnet --claude
```

The live execution used the equivalent direct command:

```sh
node packages/wallet-bridge/scripts/week3-smoke.mjs --live-testnet --claude
```

Omit `--claude` to run only the deterministic real-stdio/payment cases. Without `--live-testnet`, the script only prints help. It is **not** part of `test`, CI, or package publication. It reuses the backend's built sample-provider implementation and the production bridge; no dependencies or duplicate payment/signing implementation were added.

The driver starts its own API with `APP_PORT=3100`, matching `APP_URL`, `PAYOUT_ENABLED=false`, and local insecure-provider URLs enabled. It starts no recovery worker because this run settled synchronously. Only newly created services are patched during cleanup; database access by the observer is read-only. This verifies settled-result recovery, **not** an injected ambiguous-settlement/worker scenario.

Each paid tool call is limited to 0.011 USDC; the two calls authorize at most 0.022 USDC, well below the 1-USDC run cap. The initial bridge daily budget is 0.05. Never rerun a new paid call to resolve an uncertain outcome: preserve the original home/reservation and recover it. No ledger is reset or deleted to free budget.

## Private evidence and safety

The driver printed an OS-temporary canonical directory containing its private report/home/logs. For this run the directory basename is `steai-week3-rQ1oQP`, with `report.json` and `bridge/` inside. The directory was later moved intact to private storage outside the repository; its path is not needed by other machines. Permissions were separately verified: directory/home **0700**, report/key/config/ledger **0600**.

Backend `.env` was parsed only inside the observer process. Only the payer seed was extracted to the 0600 import file; it was never passed as a CLI argument or bridge environment variable. Bridge and headless processes received an allowlisted host environment, not backend credentials. Private reports/logs/wallet/replay files remain outside Git. The retained successful-run home has zero payment caps and intact history.

No mainnet transactions, payouts, database resets, dependency changes, root/CI edits, commits, publication, browser changes, or host client-config changes were made by this verification task.

## Automation and verification files

- `packages/wallet-bridge/scripts/week3-smoke.mjs` — opt-in live driver and sanitized evidence writer
- `packages/wallet-bridge/package.json` — `testnet:smoke`, script formatting included in `lint:ci`
- `packages/wallet-bridge/README.md` — safe reproduction and evidence link
- `docs/sow-1/week-3-live-evidence.md` — this record

No live-only bridge defect was encountered; production source changes/regression fixes were unnecessary. After the live run, only report wording/auth-blocker classification and documentation were refined; no additional paid run was made.

Package verification passed: `typecheck`, `lint:ci`, **140/140 tests**, and `build`; non-opt-in smoke help also passed. Existing tests cover temporary client-config merging without touching host settings. Browser checks and the parent's final step-18 decision remain separate; this record does not mark that step complete.
