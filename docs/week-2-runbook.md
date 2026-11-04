# Week 2 — safe payments, ledger and payouts

Implements SOW Week 2 on **Stellar Testnet only**. Includes the minimal Provider Portal Earnings page. Integration-test infrastructure was removed at the user's request; verification uses unit tests and real API/worker/Postgres/Redis/OZ Channels/Stellar RPC flows instead.

## Implemented behavior

- Charge only after a bounded, valid JSON/2xx provider response. Provider failure/timeout never invokes settlement.
- Payment identity deduplication and payer-scoped PostgreSQL admission locks; default maximum three unresolved concurrent calls.
- `Idempotency-Key` binds payer/service/canonical request body. Replays do not forward or settle again; changed bodies conflict.
- **Retain an independent `X-Steai-Result-Token`** for retrieving a cached result. Signed payment authorization is public on-chain, including in failed transactions, so it is not a result-access credential. See [gateway contract](../backend/src/api/gateway/README.md).
- Ambiguous facilitator results, lost acknowledgements and timeouts return `202`, `charged: "unknown"`. Recovery confirms the exact on-chain authorization/transfer or establishes complete retained absence after expiry. It never retries settlement or guesses from a local timeout.
- Integer atomic accounting, immutable provider/wallet/price snapshots, default 10% fee added to provider price, durable reconciliation proof.
- Batch payouts group by provider/wallet, at most 100 classic USDC payment operations. Signed envelope/hash and reservations are committed **before submission**. Restart observes/resubmits only that envelope; unresolved batches block new treasury sequences. Reservations release only on conclusive failure/absence.
- Separate background worker: recovery, reconciliation, scheduled payout and threshold payout. API processes never execute payout jobs.
- JWT owner-scoped `/v1/provider/earnings/{summary,payouts,requests}` and `/dashboard/earnings`: pending, reserved, confirmed paid, unresolved records and Stellar Expert links. [API response contract](../backend/src/api/payout/earnings-api.md).

## Configuration

Existing Week 1 credentials are reused. Keep keys in local environment files, never Git or logs. Treasury signing key must match the configured treasury address; payout execution rejects non-testnet configuration.

| Variable | Default / meaning |
| --- | --- |
| `PLATFORM_FEE_BPS` | `1000` (10%, rounded up in atomic units) |
| `GATEWAY_MAX_CONCURRENT_PER_PAYER` | `3` |
| `GATEWAY_SETTLE_TIMEOUT_MS` | `35000`; use `500` only on the fault-injection API |
| `X402_FACILITATOR_TIMEOUT_MS` | Bounded facilitator HTTP requests; see `.env.example` |
| `PAYOUT_ENABLED` | `false` — explicit opt-in required |
| `PAYOUT_INTERVAL_MS` | `300000` (five minutes) |
| `PAYOUT_THRESHOLD_AMOUNT` | `0.05` USDC; configuration converts to atomic units |
| `PAYOUT_MIN_AMOUNT` | `0.0000001` USDC |
| `PAYOUT_MAX_OPS_PER_TX` | `100` |
| `SETTLEMENT_RECOVERY_INTERVAL_MS` | `60000` |
| `RECONCILE_INTERVAL_MS` | `600000` |
| `TREASURY_SECRET_KEY` | Local-only treasury signer |

`payoutsEnabled` in the portal describes configuration, not worker health. The API does not invent a next execution timestamp. Reconciliation preserves unexplained and pending-payout amounts instead of presenting them as a fully balanced ledger.

## Reproduce

Prerequisites: Node 24, pnpm, local Postgres/Redis, funded testnet payer, real OZ Channels key, API signing/auth keys and USDC trustlines. Commands run from repository root.

```bash
pnpm --filter @steai/provider-kit build
pnpm --filter @steai/backend migration:up
pnpm --filter @steai/backend build
```

Prepare a fresh second payout wallet. Use a new private file **outside the repository**, then load it without printing values:

```bash
pnpm --filter @steai/backend testnet:setup-accounts \
  --second-provider --secrets-file /absolute/private/week2-keys.env
set +x
set -a
. /absolute/private/week2-keys.env
set +a
```

In separate terminals, run normal API, fault-injection API, and recovery worker. All use the same database and credentials. Keep payouts disabled while collecting payments so the eventual batch includes multiple destinations.

```bash
APP_PORT=3000 APP_URL=http://localhost:3000 PAYOUT_ENABLED=false \
  GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true GATEWAY_MAX_CONCURRENT_PER_PAYER=3 \
  pnpm --filter @steai/backend exec env-cmd --no-override node dist/main

APP_PORT=3002 APP_URL=http://localhost:3002 PAYOUT_ENABLED=false \
  GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true GATEWAY_MAX_CONCURRENT_PER_PAYER=3 \
  GATEWAY_SETTLE_TIMEOUT_MS=500 \
  pnpm --filter @steai/backend exec env-cmd --no-override node dist/main

PAYOUT_ENABLED=false \
  pnpm --filter @steai/backend exec env-cmd --no-override node dist/background
```

Run the live smoke script. It starts its own loopback signed sample provider, performs real SEP-10 onboarding, creates two uniquely named services and returns **only those services** to Draft afterward. It does not reset historical data. Each independent run needs a fresh second wallet. The signing budget includes even authorizations intended to be rejected; actual paid calls cost much less than the one-USDC cap.

```bash
pnpm --filter @steai/backend testnet:week2-smoke \
  --api-url http://localhost:3000 --unknown-api-url http://localhost:3002 \
  --report /absolute/private/week2-smoke.json --max-usdc 1

pnpm --filter @steai/backend reconcile:run \
  --csv /absolute/private/before-payout.csv
PAYOUT_ENABLED=true pnpm --filter @steai/backend payout:run
# If pending, repeat: it observes/resumes the same persisted transaction.
PAYOUT_ENABLED=true pnpm --filter @steai/backend payout:run
pnpm --filter @steai/backend reconcile:run \
  --csv /absolute/private/after-payout.csv
```

Then run the frontend against `http://localhost:3000`, sign in as the provider, and open `/dashboard/earnings`. See [detailed script instructions](../backend/src/scripts/testnet/README.md), [worker operations](../backend/src/background/README.md), and [payout/reconciliation invariants](../backend/src/api/payout/README.md).

Do not clear reservations or change unknown settlements to failed manually. RPC errors/retention gaps are not evidence of non-payment. Keep the saved private wallet files for subsequent testing; exports are sanitized, exclusive-create files with mode `0600`.

## Live evidence — 2026-11-03

Real local APIs on 3000/3002, frontend 3001, Postgres/Redis, signed sample provider, OZ Channels testnet and public Stellar RPC. Recovery worker interval shortened to five seconds for this run; its normal settle-staleness guard remained in effect. No payment/facilitator/ledger response was mocked.

| Scenario | Observed result |
| --- | --- |
| Paid call, provider 1 | HTTP 200, exactly one forward/settlement; [transaction](https://stellar.expert/explorer/testnet/tx/3ea0c17c5ca58851ac7e6f502b3f8213ad4719cc516a79273f24d6aad6be9ae4) |
| Paid call, fresh provider 2 wallet | HTTP 200; [transaction](https://stellar.expert/explorer/testnet/tx/21e1f702ad57b2c15e21e71820f2f47bdf5b13e4d90b9c46ff5815b279ae57a1) |
| Same payment header; same key with fresh header | Both HTTP 200 with replay header and retained result token; no extra provider invocation, DB request or payer debit |
| Same payment with changed body | HTTP 409; no extra debit |
| Provider 503 | HTTP 502, `charged:false`, request PROVIDER_FAILED; unchanged balance |
| Provider timeout | HTTP 504, `charged:false`, request PROVIDER_TIMEOUT; unchanged balance |
| Five parallel delayed calls | Three HTTP 200 and two HTTP 429; only three provider invocations and debits |
| Forced settlement deadline | HTTP 202/unknown → background SETTLED/MATCHED; [recovered transaction](https://stellar.expert/explorer/testnet/tx/954764ffaa44e5d8a047e7ab3c2bc2521edbeb77fb054e4e33a389d6d03eb3be) |
| Rejected/unused authorizations | Complete independent post-expiration ledger scans established absence, not merely immediate unchanged balances |
| Payer debit for the passing run | **0.0660000 USDC**, six confirmed calls; fee split 0.0100000 provider + 0.0010000 fee per call |
| Batch payout | **0.1500000 USDC to four distinct wallets**, one SUCCESS transaction in ledger **5537401** |
| Payout restart/resume | First CLI returned pending; second resumed one batch, confirmed it with **zero additional submission attempts** |
| Reconciliation | 15 settled receipts MATCHED, one confirmed batch MATCHED, no mismatch/not-found/pending receipts, zero unpaid/reserved confirmed liabilities |
| Browser | Real provider SEP-10 session, correct totals/payout links, independent pagination, desktop and 390px mobile without page overflow |

### Batch payout

[**View successful batch on Stellar Expert**](https://stellar.expert/explorer/testnet/tx/6382069e37af125c89aaeb84b30260bef7c89c01dec8dbcbe6cef080a5fcd566)

The browser displayed **Successful** and all four transfers; RPC independently confirmed the source, USDC issuer, destinations, amounts and balances:

| Destination | USDC |
| --- | ---: |
| `GBIF3EX2UWMMMCD2IFNCV2EH6RDSKMKJKHNWOUYUVAE36M5GV4RJNLJS` | 0.1200000 |
| `GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN` | 0.0100000 |
| `GBNCAOHDH2XXOZVS7JH4SJSIQHGJMJYQELEVW67UKZWW3GCJ4F5SEPC6` | 0.0100000 |
| `GDLJEJD25FORNS46HHRRUCTKX2D7ALZULIOOMV5HLSYM62BI3K5SHLUP` | 0.0100000 |

It includes existing confirmed Week 1 liabilities and both Week 2 executions. The first execution reached real recovery successfully but its script incorrectly compared the public string status to a numeric DB enum. The assertion was fixed to use the API DTO/string status, and the full script then passed. This was not a gateway recovery failure; both attempts' legitimate receipts remain in accounting.

### Explicit remaining legacy uncertainty

The complete database report is **INCOMPLETE**, not falsely green: two Week 1 `SETTLE_FAILED` rows, nominal total **0.0220000 USDC**, lack sufficient historical identity/proof to decide their outcome. They predate these changes, are excluded from payout eligibility and remain clearly unresolved in API/UI/report. Every new confirmed Week 2 receipt and the payout match on-chain.

Post-payout accounting: confirmed received **0.1650000**, platform fees **0.0150000**, paid **0.1500000**, treasury balance **0.0300000 USDC**. Surplus can include previous deposits/fees; it is not silently allocated to providers or used to resolve those legacy uncertainties.

The browser provider owner saw **0.1400000 USDC paid across 14 requests**; the separate payer/provider owner saw **0.0100000 across one request**, without cross-owner rows. Auth used real SEP-10 signing with configured testnet credentials, not fabricated JWTs. Freighter's interactive signing dialog was **not** exercised. Previous browser storage was restored. Temporary smoke services were left Draft.

## Evidence files

- [Passing live report and complete absence coverage](evidence/week-2/smoke.json)
- [Independent payout RPC proof summary and balances](evidence/week-2/payout-proof.json)
- [Payment records CSV](evidence/week-2/payments.csv)
- [Reconciliation report, including legacy uncertainty](evidence/week-2/reconciliation.md)
- [Desktop Earnings](evidence/week-2/earnings-desktop.png), [mobile Earnings](evidence/week-2/earnings-mobile.png), [Stellar Expert batch](evidence/week-2/payout-explorer.png)

## Quality gates

Final verification passed: backend typecheck, lint, **48 suites / 667 tests**, build; frontend typecheck, lint/Prettier, production build; provider-kit build. Integration tests were intentionally not run/reintroduced. Owned API/worker/frontend test processes were stopped after verification.

```bash
pnpm --filter @steai/provider-kit build
pnpm --filter @steai/backend typecheck
pnpm --filter @steai/backend lint:ci
pnpm --filter @steai/backend test
pnpm --filter @steai/backend build
pnpm --filter @steai/frontend typecheck
pnpm --filter @steai/frontend lint:ci
NEXT_PUBLIC_SITE_URL=http://localhost:3001 NEXT_PUBLIC_API_URL=http://localhost:3000 \
  pnpm --filter @steai/frontend build
```

There is no new integration suite or `test:int` command, per the revised request. The frontend has no test runner. No mainnet transactions, dependency installs, or commits were performed.
