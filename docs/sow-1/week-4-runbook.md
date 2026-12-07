# Week 4 — public Testnet deployment, sample services and smoke tests

Stellar **Testnet only**. This runbook reproduces Deliverable 4: the public deployment, the original three sample services, the end-to-end smoke test (custom agent script + MCP bridge + Claude Code), batch payout and reconciliation. Results: [week-4-test-report.md](week-4-test-report.md). Operations: [runbook.md](../runbook.md).

## Live environment

| | URL |
| --- | --- |
| Web app (Explorer, guides, Provider Portal) | <https://steai.zenno.moe> |
| Gateway API | <https://api-steai.zenno.moe> (`/health`, `/v1/gateway/info`, `/v1/services`) |
| OpenAPI catalog | <https://api-steai.zenno.moe/v1/catalog/openapi.json> |
| x402 Bazaar | <https://api-steai.zenno.moe/discovery/resources> |
| Sample provider host (verified) | `https://217.216.35.43:4100` — `/echo`, `/chat`, `/generate-image` (when configured), `/fail` (gateway-signed requests only) |

| Sample service | Category | Price + fee = total | Payout wallet |
| --- | --- | --- | --- |
| `demo-echo` | demo | 0.01 + 0.001 = **0.011 USDC** | `GBIF3EX2…NLJS` |
| `llm-chat` (OpenAI-compatible, `gpt-5.6-luna`) | llm | 0.02 + 0.002 = **0.022 USDC** | `GDALRKXQ…DBOA` |
| `image-generation` (CLIProxyAPI Codex) | image | 0.05 + 0.005 = **0.055 USDC** | `GDALRKXQ…DBOA` |
| `demo-provider-outage` (always 503) | demo | 0.01 + 0.001 = **0.011 USDC** | `GBIF3EX2…NLJS` |

The two payout wallets let one payout transaction pay two providers. A web-search sample service is deferred until a search backend is provided.

## 1. Deploy

Follow [runbook §4](../runbook.md#4-deploy--redeploy). Week 4 shipped no new migrations. After the backend build, restart `[steai] mock` as well (it loads `backend/dist`).

## 2. List the sample services

The demo host `217.216.35.43:4100` is verified for the owning provider account. List/update idempotently through SEP-10 (no payments):

```sh
pnpm --filter @steai/backend testnet:list-sample-services \
  --api-url https://api-steai.zenno.moe --provider-base-url https://217.216.35.43:4100 \
  --home-domain steai.zenno.moe --web-auth-domain api-steai.zenno.moe \
  --owner-secret-env PAYER_SECRET_KEY \
  --llm-payout-wallet GDALRKXQGRC2XFEEWEUE3A4S7FTNF7UAXGJ6GUGZSBPRTBTVHLN2DBOA
```

Before publishing the image service, configure the wrapper and the media DNS/proxy (see below). Use `--only llm-chat,image-generation` with `--dry-run` to review changes first; pass the provider2 payout address explicitly as above. A second run prints `unchanged` for the selected services. A fresh second payout wallet can be created with `testnet:setup-accounts --second-provider --secrets-file /abs/private/file.env`.

### Real image service: readiness and smoke checks

The signed provider endpoint remains on the verified host. Configure a separate public HTTPS hostname, `mock-steai.zenno.moe`, that preserves Host and serves **only** GET /generated/<id>.png. Do not proxy the local development admin routes. Use a dedicated private storage directory. Set the listing's `--image-models` to match the provider's allowlist (default: gpt-image-2.5,gpt-image-2).

1. Check /health on the provider IP with its trusted CA. Its route list must include /generate-image; a direct unsigned POST there must return 401. The public media hostname must have a valid certificate and return 404 for /health and invalid image IDs.
2. Confirm the unpaid gateway challenge (HTTP 402):

   ~~~sh
   curl -sS -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' \
     -d '{"prompt":"A red circle on white"}' https://api-steai.zenno.moe/v1/gateway/services/image-generation/call
   ~~~

3. Only with separate spending approval, call the service once with the same JSON via x402. Fetch the returned `image.url` without credentials and verify HTTP 200, Content-Type image/png and the PNG bytes. Treat the URL as a bearer capability: do not put it in public logs or reports. A link expires after 24 h and can disappear earlier if the 500 MB store fills. The image smoke is **not** part of the original Week 4 smoke budget below.

## 3. Prepare two agent wallets (outside the repository)

```sh
mkdir -m 700 ~/.steai-week4
for h in bridge agent; do
  STEAI_HOME=$HOME/.steai-week4/$h npx -y steai-wallet-bridge@0.1.0 \
    init --gateway https://api-steai.zenno.moe --client print
done
# from a checkout before publication:
#   STEAI_HOME=… node packages/wallet-bridge/dist/cli.js init --gateway https://api-steai.zenno.moe --client print
pnpm --filter @steai/backend testnet:fund-usdc --to <bridge address> --amount 0.5
pnpm --filter @steai/backend testnet:fund-usdc --to <agent address> --amount 0.5
```

`bridge` is driven through the real MCP stdio server; `agent` is used by the plain x402 HTTP "custom agent".

## 4. Run the smoke test

```sh
pnpm --filter steai-wallet-bridge build
pnpm --filter steai-wallet-bridge testnet:week4-smoke --live-testnet \
  --home $HOME/.steai-week4/bridge --agent-home $HOME/.steai-week4/agent \
  --report $HOME/.steai-week4/reports/week4-smoke.json \
  --provider-wallets GBIF3EX2UWMMMCD2IFNCV2EH6RDSKMKJKHNWOUYUVAE36M5GV4RJNLJS,GDALRKXQGRC2XFEEWEUE3A4S7FTNF7UAXGJ6GUGZSBPRTBTVHLN2DBOA \
  --payout-wait-minutes 30 --claude
# add --use-npx to drive the published package instead of the local build
```

| Case | How it is proven (public evidence only) |
| --- | --- |
| Discovery | REST search, OpenAPI `x-payment-info`, Bazaar `accepts` and the decoded 402 `PAYMENT-REQUIRED` agree on price, treasury and asset |
| Over-budget blocked | max-per-call, daily budget and category each rejected by the bridge with no new signing intent and unchanged balance |
| Successful paid call | MCP `demo-echo` and `llm-chat`, custom-agent `llm-chat`: `success`, exact fee-inclusive debit, Stellar Expert link |
| Duplicate not charged twice | MCP: recovery with the same reservation; HTTP: same `Idempotency-Key` + result token returns `X-Steai-Idempotent-Replay: true`, same request ID, no extra debit after 20 s |
| Failed provider not charged | `demo-provider-outage` via MCP (`not_charged`) and HTTP (424, status lookup `charged:false`), unchanged balance |
| Claude Code (model-driven) | `claude -p` with only the four STEAI tools: search → details → one paid call → wallet status; exactly one new signed reservation, charged |
| Batch payout received | Horizon: a treasury transaction with memo `steai-payout:*` after the run start paying both provider wallets; provider balance deltas |

Budget: every signed authorization counts toward `--max-usdc` (default and hard cap 1 USDC); a full run authorizes 0.11 USDC and debits 0.066 USDC. The report (0600, never overwritten) contains only public addresses, request IDs, amounts and transaction links. On failure the script restores bridge limits; preserve both homes and recover pending reservations instead of paying again.

## 5. Reconcile

On the host (CSV kept private, 0600):

```sh
pnpm --filter @steai/backend reconcile:run --csv /abs/private/week4-reconcile.csv
```

Expected: coverage complete; every run request either `SETTLED`/`MATCHED` with a payout transaction, or `PROVIDER_FAILED` without a transaction; `mismatch 0`, `notFound 0`, `issues 0`.

## 6. Manual checks (user actions)

- **Claude Desktop / Cursor UI:** follow the checklist in [demo-script.md](demo-script.md#claude-desktop--cursor-checklist).
- **Provider Portal:** sign in with Freighter, open **Earnings**: Paid balance, payout rows and Stellar Expert links.
- **Screenshot walkthrough:** follow the [shot list](demo-script.md) and compare with the [captioned screenshots](screenshot-walkthrough.md).
