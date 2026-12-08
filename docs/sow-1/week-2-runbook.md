# Week 2 — safe payments, ledger and payouts

Implements SOW Week 2 on **Stellar Testnet only**. Includes the minimal Provider Portal Earnings page. Integration-test infrastructure was removed at the user's request; verification uses unit tests and real API/worker/Postgres/Redis/OZ Channels/Stellar RPC flows instead.

## Implemented behavior

- Charge only after a bounded, valid JSON/2xx provider response. Provider failure/timeout never invokes settlement.
- Payment identity deduplication and payer-scoped PostgreSQL admission locks; default maximum three unresolved concurrent calls.
- `Idempotency-Key` binds payer/service/canonical request body. Replays do not forward or settle again; changed bodies conflict.
- **Retain an independent `X-Steai-Result-Token`** for retrieving a cached result. Signed payment authorization is public on-chain, including in failed transactions, so it is not a result-access credential. See [gateway contract](../../backend/src/api/gateway/README.md).
- Ambiguous facilitator results, lost acknowledgements and timeouts return `202`, `charged: "unknown"`. Recovery confirms the exact on-chain authorization/transfer or establishes complete retained absence after expiry. It never retries settlement or guesses from a local timeout.
- Integer atomic accounting, immutable provider/wallet/price snapshots, default 10% fee added to provider price, durable reconciliation proof.
- Batch payouts group by provider/wallet, at most 100 classic USDC payment operations. Signed envelope/hash and reservations are committed **before submission**. Restart observes/resubmits only that envelope; unresolved batches block new treasury sequences. Reservations release only on conclusive failure/absence.
- Separate background worker: recovery, reconciliation, scheduled payout and threshold payout. API processes never execute payout jobs.
- JWT owner-scoped `/v1/provider/earnings/{summary,payouts,requests}` and `/dashboard/earnings`: pending, reserved, confirmed paid, unresolved records and Stellar Expert links. [API response contract](../../backend/src/api/payout/earnings-api.md).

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
pnpm --filter @zennomi/steai-provider-kit build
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

Then run the frontend against `http://localhost:3000`, sign in as the provider, and open `/dashboard/earnings`. See [detailed script instructions](../../backend/src/scripts/testnet/README.md), [worker operations](../../backend/src/background/README.md), and [payout/reconciliation invariants](../../backend/src/api/payout/README.md).

Do not clear reservations or change unknown settlements to failed manually. RPC errors/retention gaps are not evidence of non-payment. Keep the saved private wallet files for subsequent testing; exports are sanitized, exclusive-create files with mode `0600`.

## Live evidence — 2026-12-08

Real local APIs on 3200/3202 (3000 was taken by another process), frontend 3101, Postgres/Redis, the in-process signed sample provider, OZ Channels testnet and public Stellar RPC. The background recovery worker ran with its default interval and `PAYOUT_ENABLED=false`. The payer was `GAC3…HB2M`; the second payout wallet `GAFM…FLPL` was created fresh for this run. Smoke run `e17736f7-3f35-40e1-8067-30a0064c6ab9`, 03:55–03:59 UTC. No payment/facilitator/ledger response was mocked.

| Scenario | Observed result |
| --- | --- |
| Paid call, provider 1 | HTTP 200, exactly one forward/settlement; [transaction](https://stellar.expert/explorer/testnet/tx/8680d5d8657fae19205afc1be32bf9b179dc10a40e812313e720fbbc888afeed) |
| Paid call, fresh provider 2 wallet | HTTP 200; [transaction](https://stellar.expert/explorer/testnet/tx/4cccb6a88147300979f700875584825934fc34824a86ed7567c1cea12e8d219e) |
| Same payment header; same key with fresh header | Both HTTP 200 with replay header and retained result token; no extra provider invocation, DB request or payer debit |
| Same payment with changed body | HTTP 409; no extra debit |
| Provider 503 | HTTP 424, `charged:false`, request PROVIDER_FAILED; unchanged balance |
| Provider timeout | HTTP 424, `charged:false`, request PROVIDER_TIMEOUT; unchanged balance |
| Five parallel delayed calls | Three HTTP 200 and two HTTP 429; only three provider invocations and debits |
| Forced settlement deadline | HTTP 202/unknown → background SETTLED/MATCHED; [recovered transaction](https://stellar.expert/explorer/testnet/tx/b2574b19e0a22573bee60bd702f6e0874cec4f3666dd0a28ba2fd858d619830f) |
| Rejected/unused authorizations | Complete independent post-expiration ledger scans established absence for all six cases, not merely immediate unchanged balances |
| Payer debit for the passing run | **0.0660000 USDC** (21.9739000 → 21.9079000), six confirmed calls; fee split 0.0100000 provider + 0.0010000 fee per call. Signed authorizations totalled 0.1320000 USDC |
| Batch payout | **0.0810000 USDC to three distinct wallets**, one SUCCESS transaction in ledger **6135793** |
| Payout restart/resume | First CLI returned pending; second resumed one batch, confirmed it with **zero additional submission attempts** |
| Reconciliation | 9 settled receipts MATCHED, the new batch MATCHED, no mismatch/not-found/pending receipts, zero unpaid/reserved liabilities |
| Browser | Provider Earnings for both owners with real SEP-10 sessions; correct totals and payout links |

### Batch payout

[**View successful batch on Stellar Expert**](https://stellar.expert/explorer/testnet/tx/5a953ee1113c4ef95128ee90165ba7b9f22291c9947c4fbefa221cf36fcf93d8)

Horizon independently confirmed the source (treasury `GAM6…PBFQ`), destinations and amounts:

| Destination | USDC |
| --- | ---: |
| `GBIF3EX2UWMMMCD2IFNCV2EH6RDSKMKJKHNWOUYUVAE36M5GV4RJNLJS` | 0.0700000 |
| `GAC3BDFICYGIUMIVPP2PDTPYSFIO7NGXCV5MRH7SGD3G7HBKMP4PHB2M` | 0.0010000 |
| `GAFM47QASPJJGV3OKID6MCPMODCGAGECIWMQZFTO4MPVRTSZPUK7FLPL` | 0.0100000 |

It includes the confirmed Week 1 liabilities from the same day (two `echo` calls for `GBIF…NLJS`, one `image-generation` call for `GAC3…HB2M`) and the Week 2 smoke receipts.

### Explicit remaining legacy uncertainty

The complete database report is **INCOMPLETE**, not falsely green: an older confirmed batch in this local database has no matching request rows, so its **0.1400000 USDC** is reported as unverified and excluded from the paid total. Every receipt from this run and the new payout match on-chain.

Post-payout accounting: confirmed received **0.0891000**, platform fees **0.0081000**, paid **0.0810000**, treasury balance **0.0111000 USDC**. Surplus can include previous deposits/fees; it is not silently allocated to providers.

The provider owner `GBIF…NLJS` saw **0.0800000 USDC paid across 8 requests**; the payer/provider owner `GAC3…HB2M` saw **0.0010000 across one request**, without cross-owner rows. Both sessions came from real SEP-10 challenges signed with the configured testnet keys, not fabricated JWTs; a wallet extension's signing dialog was **not** exercised. The sessions were logged out afterwards. Temporary smoke services were left Draft.

## Quality gates

Final verification passed: backend typecheck, lint, **48 suites / 667 tests**, build; frontend typecheck, lint/Prettier, production build; provider-kit build. Integration tests were intentionally not run/reintroduced. Owned API/worker/frontend test processes were stopped after verification.

```bash
pnpm --filter @zennomi/steai-provider-kit build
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
