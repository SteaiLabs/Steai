# Step 11 live-script handoff

**Do not execute payment/setup commands until the parent marks step 11 complete and starts step 12.** These are live testnet scripts, not integration tests. Imports and `--help` do not access the network. No database, wallet, or existing service is reset.

Run package commands below from the repository root. All three package commands use `env-cmd --no-override`: exported environment values take precedence over `backend/.env`. Never use shell tracing (`set -x`) while loading secrets.

## Prerequisites

- Migrated local Postgres and Redis; built `@zennomi/steai-provider-kit/dist`; Node 24 and installed workspace dependencies.
- Existing configured payer with USDC, treasury with its USDC trustline, and provider signing/payout key. `STELLAR_NETWORK=TESTNET`, testnet passphrase/RPC/USDC SAC, `X402_NETWORK=stellar:testnet`, and real `X402_FACILITATOR_URL=https://channels.openzeppelin.com/x402/testnet` (plus API key if needed).
- `AUTH_STELLAR_SIGNING_SECRET`, `AUTH_STELLAR_HOME_DOMAIN`, and `AUTH_STELLAR_WEB_AUTH_DOMAIN` must match the API. The script verifies the real SEP-10 server challenge and signs/logs in with `PROVIDER_PAYOUT_SECRET_KEY`; it does not mint JWTs locally.
- API and worker use the **same DB/network/treasury/signing configuration** as the script. The script uses a read-only, logging-disabled database connection for narrowly selected evidence. Its database host must be localhost/loopback; this local harness does not support DB TLS options.
- A **fresh** second payout wallet: XLM-funded, confirmed authorized USDC trustline, zero USDC and no existing `service` rows for that wallet. Two services share the authenticated provider owner but have distinct payout destinations. A later independent run needs a new second-provider wallet; retain the old wallet's private file, do not reset it.
- Exclusive payer use during the run; existing in-flight states 0/1/2/6/7 cause a preflight refusal. Historical uncertain rows are not modified or declared uncharged.
- Keep `PAYOUT_ENABLED=false` on the background worker during collection. Otherwise scheduled/threshold payouts may split the two destinations across batches. Recovery still runs while payouts are disabled.

## 1. Prepare the second wallet (step 12 only)

Choose a new private path whose parent directory already exists, **outside the repository**:

```bash
pnpm --filter @steai/backend testnet:setup-accounts \
  --second-provider --secrets-file /absolute/private/week2-new-keys.env
```

Configured wallets and signing keys are preserved. Only missing keys are generated; new secrets are saved **before network activity**, mode `0600`, exclusive creation, never echoed. Existing trustlines are left alone; newly submitted trustlines must reach `SUCCESS` and be observed as authorized before the script succeeds. This uses only official testnet Friendbot for XLM, never transfers USDC. On any partial failure, **reload the same saved keys before retrying**, not fresh ones.

The generated file contains only shell-safe key/address assignments and comments, so it can be loaded without printing it:

```bash
set +x
set -a
. /absolute/private/week2-new-keys.env
set +a
```

Do this in the smoke shell and any API/worker shell if setup created previously missing gateway/treasury keys. For a retry after partial setup, load the file and omit `--secrets-file` (it refuses overwriting). Never copy generated secrets into tracked files.

## 2. Start real local processes

Use separate terminals; do not change frontend port 3001:

```bash
GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true GATEWAY_MAX_CONCURRENT_PER_PAYER=3 \
  PAYOUT_ENABLED=false pnpm --filter @steai/backend start:dev

PAYOUT_ENABLED=false pnpm --filter @steai/backend start:bg:dev
```

For the optional forced-unknown case, run a **second API**, same DB/config, at port 3002 with the short settle deadline. After the backend build, a non-watching second process avoids two watchers rebuilding the same directory:

```bash
APP_PORT=3002 APP_URL=http://localhost:3002 GATEWAY_SETTLE_TIMEOUT_MS=500 \
  GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true GATEWAY_MAX_CONCURRENT_PER_PAYER=3 \
  PAYOUT_ENABLED=false pnpm --filter @steai/backend exec env-cmd --no-override node dist/main
```

The normal API should retain its ordinary settle timeout (35000 ms default). Recovery runs in the real background worker (60000 ms default interval). Unknown settlement must first produce HTTP 202; a synchronous 200 is a failed forced-unknown case, not silently counted as recovery.

## 3. Run the smoke collection

```bash
pnpm --filter @steai/backend testnet:week2-smoke \
  --api-url http://localhost:3000 --unknown-api-url http://localhost:3002 \
  --report /absolute/private/week2-smoke-new.json --max-usdc 1
```

- The in-process signed sample provider uses an ephemeral unused port/domain by default. `--provider-port 4140` is available if both the port and its `localhost:4140` DB domain are unused. No separately running sample provider is needed.
- It registers/verifies its domain using the API and the sample server's runtime verification endpoint, creates/publishes two unique services at `0.01` USDC, then PATCHes only those services back to Draft in `finally`.
- Cases: success at both payout wallets; same-signature replay; fresh-signature/same-key replay with the independently retained result capability; body conflict; provider 503; provider timeout; five simultaneous delayed calls (exactly three successes, two 429s); optional 202 → real background recovery.
- Successful rows require exact fee split, MATCHED status and independent fresh RPC transfer proof. Provider invocations and narrowly selected DB rows are checked. Rejected/failure/unused authorizations require **complete production ledger scans after expiration**, not just an immediate unchanged balance. A conclusively recovered SETTLE_FAILED is accepted only with independent complete absence evidence and no debit. Unknown/incomplete evidence fails nonzero.
- The budget counts **every fresh signed authorization**, including ones intended to be rejected, and is capped at 1 USDC. With the default 10% fee: expected actual debit `0.0550000`, or `0.0660000` if the optional recovery settles; worst signed authorization total `0.1320000`. No payout or USDC wallet funding happens in this script.
- Allow several minutes for RPC propagation, auth expiry and worker scans. Default per-wait deadline is 420 seconds (`--wait-seconds 120..900`). HTTP/RPC/SQL operations and retries are bounded. SIGINT/SIGTERM stop new paid calls and run cleanup after outstanding bounded operations finish. Hard kills cannot guarantee cleanup.
- Omitting `--unknown-api-url` explicitly reports that case **skipped**. Payout/reconciliation verification is always external, not claimed as passed by this script.
- `--report` must be a new absolute path outside the repository; exclusive mode `0600`, never overwritten. It contains public wallet/account links, atomic-unit balances and ledger numbers, request IDs, transaction links, selected DB rows, counts, absence coverage, cleanup and failure stage. No JWTs, result tokens, signatures, XDR, raw errors or provider bodies. If cleanup fails, the report gives the new service IDs to PATCH manually; this is a nonzero failure.

## 4. External maintenance/evidence (parent step 12)

With the background worker's automatic payouts still disabled:

```bash
pnpm --filter @steai/backend reconcile:run --csv /absolute/private/week2-before-payout.csv
PAYOUT_ENABLED=true pnpm --filter @steai/backend payout:run
pnpm --filter @steai/backend reconcile:run --csv /absolute/private/week2-after-payout.csv
```

Verify a CONFIRMED/MATCHED payout batch with **at least two distinct destinations**, both provider balance increases against the smoke report, and its Stellar Expert link. Existing unrelated/legacy requests remain in reports; do not reinterpret unresolved records as unpaid. The frontend Earnings check and final runbook evidence belong to step 12, not these scripts.

## Standalone payer replay

```bash
pnpm --filter @steai/backend x402:pay echo '{"message":"hello"}' \
  --idempotency-key example-replay-1 \
  --result-token-file /absolute/private/echo-result-token
```

Repeat the same command/body/key/token file for an authorized cached response. File mode/ownership and symlinks are checked before reuse. `--result-token TOKEN` is also supported, but a private file avoids shell history/process-list exposure. Without either option, a random 32-byte base64url capability lives only in memory and cannot be recovered after exit. The script never prints it. `--show-result` explicitly opts into printing successful provider JSON, which may contain caller input. HTTP status, public request ID, outcome and valid transaction link are printed by default; raw error bodies are not.
