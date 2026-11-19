# Week 3 — discovery, local wallet bridge and web app

Stellar **Testnet only**. This delivers local stdio MCP, a durable wallet/spending policy, public REST/OpenAPI/Bazaar catalogs, Service Explorer and onboarding polish. Public hosting, npm publication and a Desktop screen recording are separate Week 4 handover work, not claimed by a passing unit test.

## Architecture and reuse

Claude Desktop / Cursor → local `@zennomi/steai-wallet-bridge` stdio server → public REST catalog / x402 HTTP gateway → signed provider → existing Week 2 settlement, recovery and ledger. The bridge never settles separately and never stores the private seed on the backend. There is no hosted MCP endpoint.

Four tools: `search_services`, `get_service`, `call_service`, `wallet_status`. Provider payloads/catalog text are untrusted data. Read the [bridge README](../packages/wallet-bridge/README.md) for inputs and security limitations.

## Prerequisites

Node 24, pnpm 12.16.1; Postgres/Redis; configured API and worker; signed sample provider; funded testnet payer and OZ Channels credentials. Reuse [Week 1](week-1-runbook.md) onboarding and [Week 2](week-2-runbook.md) worker setup. Keep all credentials, bridge homes and raw evidence outside Git. No integration-test infrastructure was reintroduced; use unit tests plus real local API/worker/RPC/facilitator checks.

Build and start from the root:

~~~sh
pnpm --filter @zennomi/steai-provider-kit build
pnpm --filter @steai/backend migration:up
pnpm --filter @steai/backend build
pnpm --filter @zennomi/steai-wallet-bridge build
pnpm dev
# In another terminal, with local configuration loaded:
pnpm --filter @steai/backend start:bg:dev
~~~

Do not stop or reset unrelated existing processes/data. For an isolated test API use a separate port and matching APP_URL; the generated catalog call URLs must point to that API. Local unsigned sample-provider administrative routes must remain loopback-only.

## One-command bridge setup

After building, from the repository root:

~~~sh
pnpm --filter @zennomi/steai-wallet-bridge exec node dist/cli.js init \
  --gateway http://localhost:3000 --client print \
  --max-per-call 0.05 --daily-budget 0.50
~~~

Default home is `~/.steai` (0700); key/config/ledger/replay files are 0600. For testing, choose a new absolute private `STEAI_HOME` outside the repository. On macOS use its canonical path (for example `/private/var/…`), not a symlink: the bridge intentionally rejects symlink paths. Import only a testnet seed from a pre-existing owned 0600 file with `--import-secret-file /absolute/private/seed`. Do not put a secret in CLI arguments, logs or MCP JSON.

Init uses Friendbot for a missing account and creates its USDC trustline. Fund USDC manually through <https://faucet.circle.com/>. Repeating init preserves the same wallet and policy. `--client print` does not modify host applications; explicitly choose `--client claude` / `cursor` / `all` to merge a backed-up entry. Paste the printed configuration into an isolated client config for tests. The local executable path is absolute. **The npm package is not published; do not use the future npx example yet.**

## Policy and recovery

~~~sh
pnpm --filter @zennomi/steai-wallet-bridge exec node dist/cli.js status
pnpm --filter @zennomi/steai-wallet-bridge exec node dist/cli.js limits --max-per-call 0.02 --daily-budget 0.20 --categories test
~~~

Limits apply to the **provider price + platform fee** using seven-decimal integer amounts. Spending state is locked across processes sharing one home. Daily budget is confirmed-today + **all unresolved reservations**, including previous UTC days. An actual 402 challenge must match the approved price, treasury, pinned Testnet USDC and sponsored-fee policy before signing.

On `pending`, use the same `call_service` tool with `{ "reservationId": "…" }`, adding the original `input` only when requested. Never start a new paid call merely to retrieve an uncertain result. Signed retries preserve authorization, idempotency key and independent result token. Response request IDs are provisional until a matching status response confirms admission: a 429/503 may carry an ID without a stored request. Neither a timeout nor a 404 proves no charge. CLI status lists safe pending IDs if an MCP response was lost.

Only conclusive gateway evidence releases a signed reservation. Keep private state intact. Corrupt/missing initialized state, stale locks and backward clocks fail closed; do not delete/reset a ledger to free budget. Current cap: 500 lifetime records, no automatic archival. Software limits protect this shared home, not other software/homes with access to the same key.

## Catalog and UI

- `GET /v1/services?q=echo&category=test&page=1&limit=12` — active services, literal escaped case-insensitive search; max limit 100.
- `GET /v1/services/:slug` — active detail; no private provider endpoint or payout wallet.
- `GET /v1/catalog/categories` — normalized active category counts.
- `GET /v1/catalog/openapi.json` — OpenAPI 3.1 per-service paid paths and fee-inclusive x-payment-info.
- `GET /discovery/resources?type=http&limit=20&offset=0` — x402 v2 Bazaar catalog; 503 when payment requirements are unavailable.
- Gateway 402 JSON and PAYMENT-REQUIRED header include the same Bazaar declaration. Examples over 2 KiB are replaced with empty objects to bound headers; full formats remain in REST. This does **not** prove a third-party facilitator indexed them.
- `/services`, `/services/[slug]` and `/docs/agents` — public UI, no wallet needed to browse. Optional `NEXT_PUBLIC_FEEDBACK_URL` enables an HTTP(S) feedback link.
- Portal Active cards link to the Explorer. Four-step checklist reuses real wallet/domain/service state; it does not falsely claim a payout has completed.

“Ratings” are automatic metrics, not user stars: successful calls and success percentage over requests created in the last 30 days. Denominator is settled + provider failed + provider timeout; unknown/in-flight/other settlement outcomes are excluded. Zero completed calls means no rate data. `lastSuccessAt` belongs to the same window. Provider JSON formats are documentation, not runtime schema enforcement.

Standards: [x402 v2](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md), [Bazaar extension](https://github.com/x402-foundation/x402/blob/main/specs/extensions/bazaar.md).

## Verification checklist

- All four packages: typecheck, lint:ci, tests where present, build. Frontend has no test runner; build requires NEXT_PUBLIC_SITE_URL=http://localhost:3001 and NEXT_PUBLIC_API_URL=http://localhost:3000.
- Real stdio MCP client: initialize → list four tools → search → detail → paid call → read result; confirm payer debit, DB row and Stellar Expert transaction.
- Recover the same paid result without another debit or provider invocation.
- Independently block max-per-call, daily budget and category; assert no signing/admission/debit.
- Provider 503 returns not_charged and releases the reservation.
- Test init/re-init and configuration merge on temporary homes/config copies, not host client settings.
- Headless Claude Code / Cursor agent smoke where available. An SDK client test is not a Desktop UI recording; report these separately.
- Browser: provider self-onboarding, Explorer search/category/clear/back/page recovery/detail/setup-copy, 390px mobile layout and earnings links. Wallet-extension signing requires user interaction.

## Execution evidence

- [Real Testnet MCP/payment evidence](week-3-live-evidence.md): stdio discovery/payment/recovery, three independent spending-policy blocks, provider 503 without charge; **0.0110000 USDC** actual debit. [Settled transaction](https://stellar.expert/explorer/testnet/tx/f311419b2d3cd56c4ed2ffd706147d899cf9eff15c89f7ffffe1a7876dbdede3).
- [Browser evidence](week-3-browser-evidence.md): user completed wallet sign-in, provider domain verification → Draft → Active → Explorer through the portal; public search/filter/detail/setup-copy and responsive checks passed after remote debugging was enabled.
- Final parent quality gates: backend **52 suites / 683 tests**, wallet bridge **140 tests**, provider-kit **6 tests**; all package typecheck/lint/build passed. Frontend has no test script. Browser-discovered metadata fix was followed by frontend typecheck/lint/build again.
- Local `pnpm pack` inspection passed: only package metadata, README and built JS/declarations included, no wallet/ledger/test artifacts. **Not published.**
- [Actual Claude Code model evidence](week-3-model-evidence.md): search → details → one paid request → same-reservation recovered result. A real timeout first retained `unknown`; the existing background worker reconciled it to **SETTLED / MATCHED** and Claude received the original echo. RPC **SUCCESS**, [transaction](https://stellar.expert/explorer/testnet/tx/90fa9b823528aafef17d1579a857077a97cab6da4b7adffc1018f68a1c030df8). Exactly **0.0110000 USDC** debited, no second authorization/debit during recovery; zero pending reservations and both caps zero. Initial isolated-settings authentication failure is retained in the earlier report; using existing user settings enabled the actual model run without editing client configuration. Claude Desktop/Cursor application interoperability remains unvalidated (setup snippets and config merging are separately tested).
- Combined recorded live runs: **0.0330000 USDC authorized**, **0.0220000 USDC actually debited**, below the approved 1 USDC ceiling.
- Cleanup: the three initial smoke services and browser-created `week3-browser-echo-1105` are Draft; the latter was returned to Draft through the Portal and removed from the public catalog. Private bridge state and financial history remain intact. Only this task’s API :3100, frontend :3101, provider :4117 and recovery worker were stopped; owned browser tabs closed. Existing user processes were not stopped. Docker/Postgres/Redis remain running; no volumes removed.

No mainnet transactions, npm publication or commits. Preserve private reports and bridge homes outside Git; unit/fake-network tests are not on-chain evidence.
