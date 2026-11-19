# Operations runbook

Consolidated runbook for the Steai Stellar **Testnet** MVP. Weekly runbooks keep the detailed history: [Week 1](week-1-runbook.md) (onboarding, x402), [Week 2](week-2-runbook.md) (safe retries, ledger, payouts), [Week 3](week-3-runbook.md) (discovery, wallet bridge), [Week 4](week-4-runbook.md) (deployment, sample services, smoke tests). Architecture: [architecture.md](architecture.md).

## 1. Local development

Requirements: Node.js 24, pnpm 12.16.1, Docker.

```sh
pnpm install
docker compose -f backend/docker-compose.yml up -d     # Postgres + Redis
cp backend/.env.example backend/.env                     # then fill the secrets (see §2)
pnpm --filter @zennomi/steai-provider-kit build          # backend imports its dist/
pnpm --filter @steai/backend migration:up
pnpm dev                                                 # API :3004, web :3005
pnpm --filter @steai/backend start:bg:dev                # worker (separate terminal)
```

Create Testnet accounts and keys once with `pnpm --filter @steai/backend testnet:setup-accounts --secrets-file /abs/private/keys.env` (keys are written 0600 outside the repo; load them into your shell or copy them into `backend/.env`). Fund the payer with USDC at <https://faucet.circle.com/>.

Run a local sample provider (echo/image/video/fail, plus `/chat` when `LLM_*` is set):

```sh
pnpm --filter @steai/backend provider:sample --port 4100
```

Quality gates (same as CI) for each package you touch:

```sh
pnpm --filter <package> typecheck && pnpm --filter <package> lint:ci \
  && pnpm --filter <package> test && pnpm --filter <package> build
```

Packages: `@steai/backend`, `@steai/frontend` (needs `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL` for build; no test script), `@zennomi/steai-provider-kit`, `@zennomi/steai-wallet-bridge`.

## 2. Configuration reference (`backend/.env`)

| Group | Keys | Notes |
| --- | --- | --- |
| App | `NODE_ENV`, `APP_URL`, `APP_PORT`, `APP_CORS_ORIGIN`, `APP_LOG_LEVEL` | `APP_URL` is the public API origin used in catalog call URLs |
| Database | `DATABASE_*` | keep `DATABASE_SYNCHRONIZE=false`; use migrations |
| Redis | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_PREFIX` | queue keys `<prefix>:bull:*`, cache `<prefix>:cache:*` |
| Auth | `AUTH_JWT_*`, `AUTH_REFRESH_*`, `AUTH_STELLAR_SIGNING_SECRET`, `AUTH_STELLAR_HOME_DOMAIN`, `AUTH_STELLAR_WEB_AUTH_DOMAIN` | SEP-10 domains must match the web/API hosts |
| Stellar | `STELLAR_NETWORK=TESTNET`, `STELLAR_NETWORK_PASSPHRASE`, `STELLAR_RPC_URL`, `STELLAR_USDC_ISSUER`, `STELLAR_USDC_CONTRACT_ID` | Testnet only |
| x402 | `X402_NETWORK=stellar:testnet`, `X402_FACILITATOR_URL`, `X402_FACILITATOR_API_KEY`, `X402_FACILITATOR_TIMEOUT_MS` | OZ Channels Testnet facilitator |
| Gateway | `GATEWAY_TREASURY_ADDRESS`, `GATEWAY_SIGNING_SECRET`, `PLATFORM_FEE_BPS` (1000), `GATEWAY_SETTLE_TIMEOUT_MS`, `GATEWAY_MAX_CONCURRENT_PER_PAYER` (3), `GATEWAY_MAX_RESPONSE_BYTES`, `GATEWAY_ALLOW_INSECURE_PROVIDER_URLS` | insecure URLs only for local/demo providers |
| Payouts | `PAYOUT_ENABLED`, `TREASURY_SECRET_KEY`, `PAYOUT_INTERVAL_MS` (300000), `PAYOUT_THRESHOLD_AMOUNT` (0.05), `PAYOUT_MIN_AMOUNT`, `PAYOUT_MAX_OPS_PER_TX` (≤100), `RECONCILE_INTERVAL_MS` (600000), `SETTLEMENT_RECOVERY_INTERVAL_MS` (60000) | treasury secret must match the treasury address |
| Scripts only | `PAYER_SECRET_KEY`, `PROVIDER_PAYOUT_SECRET_KEY`, `PROVIDER2_*`, `GATEWAY_SIGNING_PUBLIC_KEY`, `LLM_*` | never needed by the API/worker in production |

Frontend (`frontend/.env.production.local`): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_STELLAR_NETWORK=TESTNET`, optional `NEXT_PUBLIC_FEEDBACK_URL`, `NEXT_PUBLIC_GA_ID`. `NEXT_PUBLIC_*` values are embedded at build time: rebuild after changing them.

## 3. Production topology (public Testnet)

| Process (PM2 name) | Entrypoint | Port | Public URL |
| --- | --- | --- | --- |
| `[steai] api` | `backend/dist/main.js` | 3201 | <https://api-steai.zenno.moe> |
| `[steai] worker` | `backend/dist/background.js` | — | — |
| `[steai] ui` | `next start -p 3200` in `frontend/` | 3200 | <https://steai.zenno.moe> |
| `[steai] mock` | demo HTTPS wrapper around `backend/dist/scripts/dev/sample-provider.js` | 4100 | `https://217.216.35.43:4100` |

Nginx Proxy Manager terminates TLS behind Cloudflare. Postgres and Redis are shared instances on the host (dedicated `steai` database, `steai` Redis prefix). The full host-specific procedure (SSH, nvm, PM2 binary, NPM) is kept privately by the operator; the steps below are the sanitized version.

## 4. Deploy / redeploy

1. Merge to `main` and wait for CI to pass.
2. On the host, with Node 24 active: confirm a clean `main`, record `PREVIOUS_SHA=$(git rev-parse HEAD)`, `git pull --ff-only origin main`.
3. Build sequentially:
   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @zennomi/steai-provider-kit build
   pnpm --filter @steai/backend build
   NODE_OPTIONS=--max-old-space-size=2048 pnpm --filter @steai/frontend build
   pnpm --filter @steai/backend migration:show   # review new migrations
   pnpm --filter @steai/backend migration:up     # only after review
   ```
4. Restart **by name only**, health-checking each before the next:
   ```sh
   pm2 restart "[steai] api" --update-env && curl -fsS http://127.0.0.1:3201/health
   pm2 restart "[steai] worker" --update-env && pm2 logs "[steai] worker" --lines 50 --nostream
   pm2 restart "[steai] ui" --update-env && curl -fsSI http://127.0.0.1:3200
   pm2 restart "[steai] mock" --update-env   # after backend builds (it loads backend/dist)
   ```
5. Verify public HTTPS: `/health`, `/v1/services`, `/v1/catalog/openapi.json`, `/discovery/resources`, web `/services`, `/docs/*`; an unpaid `POST …/call` must return **402**. Then `pm2 save`.

Never use `pm2 restart all`/`delete all`, `git reset --hard`, `DATABASE_SYNCHRONIZE=true`, `FLUSHALL` or similar on the shared host. Do not run a second payout-enabled worker against the same treasury.

**Rollback:** only to a known-good commit compatible with the current schema: `git checkout --detach "$PREVIOUS_SHA"`, rebuild as in step 3, restart by name, health-check, `pm2 save`. Never revert migrations or edit payout rows by hand; stop and plan a recovery instead.

## 5. Sample services

The demo provider wrapper exposes only `GET /health`, `GET /.well-known/steai-verification.txt` and signed `POST /echo`, `/chat`, `/fail` (the local admin route is not exposed). Its private 0600 config holds the gateway public key, verification token and the LLM upstream (`llm.baseUrl`, `llm.apiKey`, `llm.models`, `llm.dailyRequestLimit`). The `/chat` route caps prompts at 4 000 characters, 512 output tokens, 4 concurrent calls and a daily request quota (503 when exhausted, so agents are not charged).

List or update the catalog entries idempotently (SEP-10 login as the owning provider; no payments):

```sh
pnpm --filter @steai/backend testnet:list-sample-services \
  --api-url https://api-steai.zenno.moe --provider-base-url https://217.216.35.43:4100 \
  --home-domain steai.zenno.moe --web-auth-domain api-steai.zenno.moe \
  --owner-secret-env PAYER_SECRET_KEY --llm-payout-wallet G… [--dry-run]
```

## 6. Worker jobs, payouts and reconciliation

| Job | Interval | Purpose |
| --- | --- | --- |
| `settlement-recovery` | 60 s | resolve unknown settlements from on-chain proof |
| `payout-threshold` | 60 s | batch payout when eligible total ≥ threshold |
| `payout-schedule` | `PAYOUT_INTERVAL_MS` | batch payout on schedule |
| `reconciliation` | `RECONCILE_INTERVAL_MS` | match records and batches with USDC transfers |

Manual operations (from the repository root on the host):

```sh
pnpm --filter @steai/backend reconcile:run --csv /abs/private/reconcile.csv   # report + CSV export (0600)
PAYOUT_ENABLED=true pnpm --filter @steai/backend payout:run                     # one manual batch
```

A healthy report shows coverage **complete**, `mismatch 0`, `notFound 0`, `issues 0`, unpaid liabilities equal to pending earnings, and a non-negative treasury surplus (platform fees).

## 7. Payment recovery rules

- `pending` / `charged: unknown` is never failure evidence. Agents recover with the **same reservation** (bridge) or the same `Idempotency-Key` + result token (HTTP); never pay again.
- The worker decides unknown settlements from on-chain proof. Do not edit request rows or reset a bridge ledger to free budget.
- Provider failures answer **424** with `charged:false`. A CDN-generated 502/504 page means the request did not reach the gateway response path; treat it as unknown and recover.

## 8. Testnet funds

- Agent/beta wallets: `pnpm --filter @steai/backend testnet:fund-usdc --to G… --amount 1` (from the configured payer, ≤ 5 USDC per run, recipient needs a USDC trustline).
- Top up the payer at <https://faucet.circle.com/>. The treasury needs XLM for payout fees (Friendbot).

## 9. Incident checklist

1. `curl https://api-steai.zenno.moe/health` and `pm2 ls`; read `pm2 logs "<name>" --err --lines 50 --nostream` for the affected app only.
2. Gateway `status: unavailable` (`/v1/gateway/info`): check facilitator URL/key, RPC reachability, treasury/signing keys.
3. Paid calls pending for long: check worker logs for `settlement-recovery`; check Stellar RPC health.
4. Payouts not happening: `PAYOUT_ENABLED`, treasury XLM/USDC balance, worker running, reconciliation `MATCHED` rows; run `reconcile:run`.
5. Sample `/chat` failing: `curl --cacert mock.crt https://217.216.35.43:4100/health`, upstream quota/key; agents are not charged for these failures.
6. Record the incident (time, request IDs, transactions) without secrets; never paste `.env`, `pm2 jlist` or `dump.pm2` output.
