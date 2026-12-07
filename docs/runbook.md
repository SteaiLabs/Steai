# Operations runbook

Consolidated runbook for the Steai Stellar **Testnet** MVP: local development, configuration, deployment, sample services, worker jobs, recovery, test funds, incidents and smoke tests. Architecture: [architecture.md](architecture.md). SOW 1 history (weekly runbooks, evidence, smoke reports): [sow-1/](sow-1/README.md).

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

### Local sample provider

The sample provider binds `127.0.0.1` and accepts only gateway-signed `POST` requests (`--gateway-public-key` or `GATEWAY_SIGNING_PUBLIC_KEY`). Pay a local service end to end with `pnpm --filter @steai/backend x402:pay <slug> '<json body>'`; the script prints the settlement transaction and its Stellar Expert link.

**Domain verification tokens.** `--token 'steai-verification=…'` or `STEAI_VERIFICATION_TOKEN` sets one token at startup. At runtime, the unsigned local admin route `/__mock/verification` reads (`GET`), replaces (`PUT {"token":"…"}`), adds (`POST`, deduplicated) or clears (`DELETE`) tokens; `GET /.well-known/steai-verification.txt` returns them as lines (404 when empty). Tokens are in memory and reset on restart. **Never expose `/__mock/*`** through a tunnel or reverse proxy, and never use `--skip-signature` on an exposed provider.

**Mock image and video routes.** `/image` and `/video` return JSON with **external media URLs** (Picsum images, public sample clips); nothing is generated. Input examples: `{ "prompt": "a cat", "width": 512, "height": 512, "n": 2, "seed": "demo" }` and `{ "prompt": "ocean waves", "seed": "demo" }`. Limits: `prompt` ≤ 10 000 characters, dimensions 64–2048, `n` 1–4, `seed` 1–256 characters; video responds after a 500–3000 ms delay (`--video-delay-min-ms` / `--video-delay-max-ms`). Invalid input returns 400, a missing or invalid signature 401. Full input/output contracts: [SOW 1 Week 1 runbook](sow-1/week-1-runbook.md#image-and-video-contracts).

**Failure testing.** Per-request knobs on `/image` and `/video`: `{"mock":{"fail":true,"status":503}}` (status 400–599, default 500) and `{"mock":{"delayMs":35000}}` (0–120000; exceeds a 30 s service timeout). `--fail` makes every signed route fail, `/echo` included. Expected: the gateway answers with `charged:false`, no `PAYMENT-RESPONSE`, request status `PROVIDER_FAILED` and no transaction.

```sh
pnpm --filter @steai/backend x402:pay mock-image '{"mock":{"fail":true,"status":503}}'
# Unpaid direct check of the mock only (no signature, no settlement):
pnpm --filter @steai/backend provider:sample -- --port 4100 --skip-signature
curl -sS http://localhost:4100/image -H 'Content-Type: application/json' -d '{"prompt":"a cat","n":2}'
```

Quality gates (same as CI) for each package you touch:

```sh
pnpm --filter <package> typecheck && pnpm --filter <package> lint:ci \
  && pnpm --filter <package> test && pnpm --filter <package> build
```

Packages: `@steai/backend`, `@steai/frontend` (needs `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL` for build; no test script), `@zennomi/steai-provider-kit`, `steai-wallet-bridge`.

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
| `[steai] mock` | demo HTTPS wrapper around `backend/dist/scripts/dev/sample-provider.js` | 4100 | <https://mock-steai.zenno.moe> |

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

The demo provider runs on the verified host <https://mock-steai.zenno.moe> (TLS terminated by Cloudflare / Nginx Proxy Manager, `Host` preserved). The wrapper exposes only `GET /health`, `GET /.well-known/steai-verification.txt`, `GET /generated/<id>.png` and gateway-signed `POST /chat`, `/generate-image`; `/__mock/*` and every other route are not exposed. Its private 0600 config holds the gateway public key, verification token, the LLM upstream (`llm.baseUrl`, `llm.apiKey`, `llm.models`, `llm.dailyRequestLimit`) and the image upstream and storage. The `/chat` route caps prompts at 4 000 characters, 512 output tokens, 4 concurrent calls and a daily request quota (503 when exhausted, so agents are not charged).

Live sample services (check <https://api-steai.zenno.moe/v1/services> for the current list):

| Slug | Category | Price + fee = total | Route |
| --- | --- | --- | --- |
| `reviewer-llm-chat` | llm | 0.02 + 0.002 = **0.022 USDC** | `POST /chat` |
| `image-generation` | image | 0.05 + 0.005 = **0.055 USDC** | `POST /generate-image` |

`reviewer-llm-chat` is managed in the Provider Portal. The script below manages `demo-echo`, `llm-chat`, `image-generation` and `demo-provider-outage` idempotently (SEP-10 login as the owning provider; no payments). Review with `--dry-run` first; a second run prints `unchanged`:

```sh
pnpm --filter @steai/backend testnet:list-sample-services \
  --api-url https://api-steai.zenno.moe --provider-base-url https://mock-steai.zenno.moe \
  --home-domain steai.zenno.moe --web-auth-domain api-steai.zenno.moe \
  --owner-secret-env PAYER_SECRET_KEY --llm-payout-wallet G… \
  --only image-generation [--image-models gpt-image-2.5,gpt-image-2] [--dry-run]
```

The host must already be VERIFIED for the owning provider. A second payout wallet (so one payout transaction pays two providers) can be created with `testnet:setup-accounts --second-provider --secrets-file /abs/private/file.env`.

### Image service readiness checks

The image wrapper serves generated files only through `GET /generated/<id>.png` from a dedicated private storage directory. Keep the listing's `--image-models` in line with the provider allowlist.

1. `https://mock-steai.zenno.moe/health` returns 200 and lists `/generate-image`; an unsigned `POST /generate-image` returns 401; invalid image IDs return 404.
2. The unpaid gateway challenge returns **402**:
   ```sh
   curl -sS -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' \
     -d '{"prompt":"A red circle on white"}' https://api-steai.zenno.moe/v1/gateway/services/image-generation/call
   ```
3. Only with separate spending approval, pay once via x402 and fetch the returned `image.url` without credentials: HTTP 200, `Content-Type: image/png`, valid PNG bytes. The URL is a bearer capability: keep it out of public logs and reports. Links expire after 24 h, or earlier when the 500 MB store fills.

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
5. Sample routes failing: `curl -fsS https://mock-steai.zenno.moe/health`, upstream quota/key; agents are not charged for these failures. Restart only `[steai] mock` if needed.
6. Record the incident (time, request IDs, transactions) without secrets; never paste `.env`, `pm2 jlist` or `dump.pm2` output.

## 10. Smoke tests

### Public deployment smoke (MCP bridge + custom agent)

`packages/wallet-bridge/scripts/week4-smoke.mjs` proves the SOW scenarios against the hosted gateway using only public evidence (REST/x402 API, Stellar Testnet RPC/Horizon). It looks up `demo-echo`, `llm-chat` and `demo-provider-outage`, which are **currently delisted**: before running, relist them with `testnet:list-sample-services` (§5) and make sure the public wrapper serves the matching signed routes (`/echo`, `/chat`, `/fail`).

Prepare two agent wallets **outside the repository** and fund them:

```sh
mkdir -m 700 ~/.steai-smoke
for h in bridge agent; do
  STEAI_HOME=$HOME/.steai-smoke/$h npx -y steai-wallet-bridge@0.1.0 \
    init --gateway https://api-steai.zenno.moe --client print
done
pnpm --filter @steai/backend testnet:fund-usdc --to <bridge address> --amount 0.5
pnpm --filter @steai/backend testnet:fund-usdc --to <agent address> --amount 0.5
```

Run (local build of the bridge; add `--use-npx` to drive the published package, `--claude` to include a model-driven Claude Code run):

```sh
pnpm --filter steai-wallet-bridge build
pnpm --filter steai-wallet-bridge testnet:week4-smoke --live-testnet \
  --home $HOME/.steai-smoke/bridge --agent-home $HOME/.steai-smoke/agent \
  --report $HOME/.steai-smoke/reports/smoke.json \
  --provider-wallets G…,G… --payout-wait-minutes 30
```

| Case | Proof |
| --- | --- |
| Discovery | REST search, OpenAPI `x-payment-info`, Bazaar `accepts` and the 402 `PAYMENT-REQUIRED` agree on price, treasury and asset |
| Over-budget blocked | max-per-call, daily budget and category rejected by the bridge; no new signing intent, unchanged balance |
| Successful paid call | `success`, exact fee-inclusive debit, Stellar Expert link |
| Duplicate not charged twice | MCP: same reservation; HTTP: same `Idempotency-Key` + result token returns `X-Steai-Idempotent-Replay: true`, no extra debit |
| Failed provider not charged | `demo-provider-outage` via MCP (`not_charged`) and HTTP (424, `charged:false`), unchanged balance |
| Batch payout received | treasury transaction with memo `steai-payout:*` paying both provider wallets |

Every signed authorization counts toward `--max-usdc` (default and hard cap 1 USDC). The report (0600, never overwritten) holds only public addresses, request IDs, amounts and transaction links. On failure, preserve both homes and recover pending reservations instead of paying again. Afterwards reconcile on the host (§6): coverage complete, `mismatch 0`, `notFound 0`, `issues 0`. Last recorded run: [SOW 1 Week 4 smoke test report](sow-1/week-4-test-report.md).

### Local fault-injection smoke

`pnpm --filter @steai/backend testnet:week2-smoke --api-url … --unknown-api-url … --report /abs/private/smoke.json --max-usdc 1` runs against a local API, a second API with a short settle timeout and the worker. It covers provider failure, timeouts, unknown settlement and recovery, idempotency and concurrency limits, then a manual `payout:run` and `reconcile:run`. Setup (fresh second payout wallet, three processes): [SOW 1 Week 2 runbook](sow-1/week-2-runbook.md#reproduce).

### Local bridge smoke

`pnpm --filter steai-wallet-bridge testnet:smoke --live-testnet [--claude]` drives the built bridge over real stdio MCP; it starts its own local API with payouts disabled and a loopback signed sample provider. See the [wallet bridge README](../packages/wallet-bridge/README.md).
