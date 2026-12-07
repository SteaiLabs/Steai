# Week 1 Testnet Runbook

This runbook verifies provider onboarding, the x402 gateway, signed provider forwarding, and settlement on Stellar Testnet. It intentionally excludes Week 2 payouts, reconciliation, idempotency, and recovery.

## Prerequisites

- Node 24 and pnpm 12.16.1.
- Docker with the local Postgres and Redis services.
- An OpenZeppelin Channels testnet API key.
- Freighter (for provider sign-in) and testnet USDC from the Circle faucet.

## 1. Start local dependencies

```bash
docker compose -f backend/docker-compose.yml up -d
pnpm --filter @steai/backend migration:up
```

Copy `backend/.env.example` to a local environment file and set:

```dotenv
X402_FACILITATOR_API_KEY=...
GATEWAY_TREASURY_ADDRESS=G...
GATEWAY_SIGNING_SECRET=S...
GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true
```

`GATEWAY_SIGNING_SECRET` is a dedicated Stellar Ed25519 secret and must not be reused for SEP-10. Keep `PAYER_SECRET_KEY` script-only.

## 2. Create testnet accounts

```bash
pnpm --filter @steai/backend testnet:setup-accounts
```

The script uses the configured RPC and Friendbot, creates the USDC trustline transaction through RPC, and prints local-only environment lines. Fund the printed payer address at [Circle Faucet](https://faucet.circle.com/).

Start the backend in one terminal:

```bash
pnpm --filter @steai/backend start:dev
```

## 3. Onboard and publish

1. Save the `GATEWAY_SIGNING_PUBLIC_KEY` printed by account setup in `backend/.env` (it must match the backend's `GATEWAY_SIGNING_SECRET`). Start the mock provider in a second terminal; no verification token is needed yet:

   ```bash
   pnpm --filter @steai/backend provider:sample -- --port 4100
   ```

   Alternatively pass `--gateway-public-key G...`. The mock is a standalone HTTP server; it does not need Postgres, Redis, or a wallet. Signed service requests are required by default.

2. Open `/dashboard/services`, sign in with Freighter, and add `localhost:4100` as a provider domain. Use **localhost**, not `127.0.0.1`, in the registered domain and service endpoints. The backend must have `GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true` for this local HTTP flow.
3. Copy the displayed `verificationContent` and set it without restarting:

   ```bash
   curl -sS -X PUT http://localhost:4100/__mock/verification \
     -H 'Content-Type: application/json' \
     -d '{"token":"steai-verification=<copied-token>"}'
   curl -sS http://localhost:4100/.well-known/steai-verification.txt
   ```

4. Click **Verify now**. The domain should become **Verified**.
5. Click **New service**. Fill in **Basics** (name, slug, optional description and category), **Endpoint** (URL and timeout in milliseconds), and **Pricing & payout** (provider price and payout wallet). The slug follows the name until manually edited. Use price `0.01`, timeout `30000`, and your provider payout wallet. **Use my wallet** explicitly copies the signed-in address; it can be replaced with another valid Stellar G-address. The live fee preview uses the backend configuration (normally 0.01 + 0.001 = 0.011 USDC).

   Under **Request / response format**, use **Insert example → Image**, **Video**, or **Echo** in each JSON editor, or paste your own JSON object. **Format** pretty-prints valid JSON; invalid JSON, arrays, null and primitives block submission. Blank saves as `{}`. These fields describe formats or sample payloads; they are not runtime-enforced JSON Schema rules. Click **Create draft** for each service:

   | Name | Slug | Category | Endpoint URL |
   | --- | --- | --- | --- |
   | Mock Image | `mock-image` | `image` | `http://localhost:4100/image` |
   | Mock Video | `mock-video` | `video` | `http://localhost:4100/video` |
   | Echo (optional) | `echo` | `test` | `http://localhost:4100/echo` |

6. Publish each draft. It should become **Active**. Publishing validates the actual payout wallet’s USDC receiving capability; the readiness card only checks the connected wallet. Open **Call this service** to see **Copy call URL** (a POST endpoint, not a browser GET link) and **Copy pay command**. The command is for Bash/zsh from the repository root and sends the stored input format as example request data. If your input format describes a schema, replace that JSON with a real payload before running. Private keys stay in the script environment, never in the portal.
7. Click **Edit** to update any field, including both JSON formats. Saving an Active service returns it to **Draft** and disables paid calls until you publish again. Use **Back to services** after saving, then **Publish** to restore it. A duplicate slug produces a field error; verification and publishing errors show the backend message. Description and category can be omitted on create, but the current backend does not support clearing a nonempty saved value; the form asks for a replacement instead of silently discarding that edit.

### Frontend smoke checklist

- `/` shows STEAI branding and links to the Provider Portal; sign-in opens Services. Navigation retains Services, Wallet and Profile only. `/dashboard/users` returns 404.
- On desktop and mobile: Services stays highlighted on both New and Edit routes; forms have labels, inline validation and disabled controls during submission.
- Try malformed JSON, `[]`, `null`, zero/negative prices, more than seven decimal places, invalid G-addresses and timeout outside 1–120000. None should submit. A blank JSON format round-trips as `{}`; nested objects round-trip unchanged.
- Save, reload Edit, and confirm all fields persist. Verify failed saves keep input intact, Cancel does not save, and query refetch does not overwrite unsaved edits.
- Try an unverified domain, duplicate slug and a payout wallet without a USDC trustline. Errors must be actionable; no false Active status. Domain verification failure must refresh the row to Failed.
- Format/example buttons must not submit; editing one JSON editor must not change the other. Confirm clipboard success/error feedback and per-row publishing/verification loading states.
- Run the copied pay command and follow §4 for actual settlement evidence. UI-only or mocked checks are not proof of a successful payment.

### Runtime domain tokens

All `/__mock/verification` routes are unsigned local admin routes:

| Method | Behavior |
| --- | --- |
| `GET` | Read `{ "tokens": ["steai-verification=..."] }` |
| `PUT` | Replace all tokens with `{ "token": "..." }` |
| `POST` | Add a token with `{ "token": "..." }` (deduplicated) |
| `DELETE` | Clear all tokens |

Use `Content-Type: application/json` for PUT/POST. Raw tokens or full `steai-verification=...` lines are accepted. The well-known endpoint returns all tokens as plain-text lines, or 404 when empty. Invalid updates leave existing tokens untouched. Tokens live **in memory** and reset on restart; `--token 'steai-verification=...'` or `STEAI_VERIFICATION_TOKEN` still initializes one token at startup. There is no default development token anymore.

**Local testing only:** the CLI binds `127.0.0.1`. Admin routes are unauthenticated; never expose `/__mock/*` through a public tunnel or reverse proxy. Do not use `--skip-signature` on an exposed provider.

### Image and video contracts

These endpoints return JSON containing **external media URLs**, not binary files. Nothing is actually generated from the prompt: it is echoed as metadata. Picsum supplies images; the video pool contains public sample clips. Viewing media needs internet access and depends on third-party availability. The mock itself does not fetch those URLs.

Image `inputFormat` example (paste in the service's JSON format field):

```json
{ "prompt": "a cat", "width": 512, "height": 512, "n": 2, "seed": "demo" }
```

Image `outputFormat` example:

```json
{
  "ok": true,
  "requestId": "<gateway-request-id>",
  "model": "mock-image-v1",
  "prompt": "a cat",
  "images": [
    { "url": "https://picsum.photos/seed/demo-0/512/512", "width": 512, "height": 512, "seed": "demo-0" },
    { "url": "https://picsum.photos/seed/demo-1/512/512", "width": 512, "height": 512, "seed": "demo-1" }
  ],
  "createdAt": "<ISO-timestamp>"
}
```

Video `inputFormat` example:

```json
{ "prompt": "ocean waves", "seed": "demo" }
```

Video `outputFormat` example (the clip depends on the seed):

```json
{
  "ok": true,
  "requestId": "<gateway-request-id>",
  "model": "mock-video-v1",
  "prompt": "ocean waves",
  "video": {
    "url": "https://test-videos.co.uk/vids/jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4",
    "mimeType": "video/mp4",
    "title": "Jellyfish",
    "durationSeconds": 10
  },
  "latencyMs": 1834,
  "createdAt": "<ISO-timestamp>"
}
```

- `prompt` is optional (default `"random"`, max 10000 characters); `seed` is optional (1–256 characters).
- Image defaults: `width: 512`, `height: 512`, `n: 1`. Dimensions must be integers in 64–2048; `n` in 1–4.
- Without a seed, each image gets a random UUID and each video is randomly selected. With a seed, image seeds become `<seed>-0`, `<seed>-1`, etc.; video selection is repeatable for the same pool.
- Video generation is synchronous, with random delay 500–3000 ms. Configure it using `--video-delay-min-ms 500 --video-delay-max-ms 3000` (both 0–120000; max must be at least min).
- Invalid JSON/parameters return 400; missing/invalid signatures return 401. `/echo` continues returning arbitrary JSON unchanged.

## 4. Paid call

```bash
pnpm --filter @steai/backend x402:pay mock-image '{"prompt":"a cat","n":2}'
pnpm --filter @steai/backend x402:pay mock-video '{"prompt":"ocean waves","seed":"demo"}'
# Optional JSON body; omitted body keeps the original payer-script message.
pnpm --filter @steai/backend x402:pay mock-image
pnpm --filter @steai/backend x402:pay echo
```

Expected evidence:

- The first gateway attempt receives `402` and a `PAYMENT-REQUIRED` header; `@x402/fetch` retries with payment.
- The final response is `200` with image/video URL JSON (or echo JSON) and `PAYMENT-RESPONSE`. Open a returned URL to check the media; URLs are not fetched by the gateway.
- The script prints the settlement transaction and a [Stellar Expert Testnet](https://stellar.expert/explorer/testnet) link.
- The `service_request` row is `SETTLED` and records provider amount, 10% platform fee, total amount, payer, and transaction hash.

## 5. Provider failure safety

For `/image` and `/video`, supply per-request test knobs without restarting:

```bash
pnpm --filter @steai/backend x402:pay mock-image '{"mock":{"fail":true,"status":503}}'
pnpm --filter @steai/backend x402:pay mock-video '{"mock":{"delayMs":35000}}'
```

The second example exceeds the suggested service timeout of 30000 ms. `mock.fail` must be boolean; `mock.status` must be an integer in 400–599 (default 500, used only with `fail: true`); `mock.delayMs` must be an integer in 0–120000 and overrides the route delay. `delayMs: 0` makes video tests instant. Per-request knobs do not affect `/echo`.

Alternatively stop the sample provider, or restart it with `--fail` to fail **all signed service routes**, then run the payer script again:

```bash
pnpm --filter @steai/backend provider:sample -- --port 4100 --token 'steai-verification=<copied-token>' --gateway-public-key "$GATEWAY_SIGNING_PUBLIC_KEY" --fail
pnpm --filter @steai/backend x402:pay echo
```

Expected evidence: the gateway returns `502 {"charged":false}`, no `PAYMENT-RESPONSE` is emitted, and the request row is `PROVIDER_FAILED` with no transaction hash. A direct request with a tampered `X-Steai-Signature` is rejected with HTTP 401 by the sample provider.

### Direct smoke test without payment

Stop any provider already using port 4100, then run:

```bash
pnpm --filter @steai/backend provider:sample -- --port 4100 --skip-signature
```

The mock logs a warning and does not require a gateway public key. In another terminal:

```bash
curl -sS http://localhost:4100/image -H 'Content-Type: application/json' \
  -d '{"prompt":"a cat","n":2}'
curl -sS http://localhost:4100/video -H 'Content-Type: application/json' \
  -d '{"prompt":"ocean waves","mock":{"delayMs":0}}'
curl -i http://localhost:4100/image -H 'Content-Type: application/json' \
  -d '{"mock":{"fail":true}}'
```

Expect 200 JSON for the first two calls and 500 JSON for the last. This only tests the mock, **not** payment/settlement. Restart without `--skip-signature` for end-to-end signed forwarding.

## 6. MCP spike

```bash
pnpm --filter @steai/backend spike:x402-mcp
```

Expected evidence: the in-memory `premium_echo` tool returns a paid result and the command prints the transport, approval, and Week 3 budget findings. See [`spikes/x402-mcp-stellar.md`](./spikes/x402-mcp-stellar.md).

## Frontend demo verification — 2026-11-03

Verified the cleaned portal against the real API and signed sample provider. Ports 3101 (frontend), 3100 (backend), and 4110 (provider) were used because another project occupied 3000/3001. No backend code was changed.

| Check | Result |
| --- | --- |
| Frontend quality gates | `typecheck`, `lint:ci`, and production `build` passed; no frontend test runner is configured. |
| Form/helper checks | 54 ad hoc deterministic assertions passed: optional-field omission, JSON object validation/roundtrip, price and timeout limits, G-address validation, ceiling-fee parity, 422 details, and Bash/zsh quoting. |
| UI onboarding | Added `localhost:4110`; verification failed before the file existed, displayed the backend error and Failed status, then succeeded with the token installed. |
| UI lifecycle | Created `demo-image-1103` with Image presets, published it, edited nested JSON and description, confirmed Draft status and persistence after reload, then republished. Duplicate slug displayed an inline error. |
| Optional fields | Created and edited `demo-blank-1103` with blank description/category and blank JSON formats; optional strings were omitted and JSON round-tripped as `{}`. |
| Recovery | A failed service refetch and successful retry both preserved unsaved edits. Cancel discarded changes without saving. Account-load failure now offers Retry rather than an endless skeleton. |
| Responsive/navigation | Checked at 390px and desktop width; no horizontal form overflow. Services remained active on New/Edit, authenticated sign-in redirected to Services, and `/dashboard/users` returned 404. Clipboard failure feedback and selectable command text worked in the unfocused automated browser. |
| Live paid call | `HTTP 200`, `mock-image-v1` response with two image URLs, transaction [`cf368ada…da0ccc67`](https://stellar.expert/explorer/testnet/tx/cf368adaa4bdad3787bd297b306ac9d8e607a5f3e509c212dd9c055cda0ccc67), total 0.011 USDC. |
| Failure safety | A paid attempt with `mock.fail: true, status: 503` returned `HTTP 502` and `charged: false`, with no settlement header printed. |

Authentication for these browser checks used a real SEP-10 challenge signed by the configured testnet payer key, with the returned session loaded into the isolated local demo origin. Freighter’s interactive signing prompt was **not** exercised; verify it manually before recording. No private keys or auth tokens were committed. The two temporary demo services were left as Draft, and verification processes were stopped after testing.

Known API limitation: optional description/category may be omitted, but a saved nonempty value cannot be cleared; the UI explicitly blocks that operation. The legacy auth-storage key is retained for session compatibility, and package repository links point to the actual `zennomi/steai` repository, not the removed starter.

## Evidence record

Live Testnet run on 2026-10-31. The backend ran locally with `GATEWAY_ALLOW_INSECURE_PROVIDER_URLS=true` against the OpenZeppelin Channels testnet facilitator. Onboarding (steps 3.1 to 3.6) was driven through the API with the provider payout key signing the SEP-10 challenge, not through the Freighter UI. Service `echo` was priced at 0.01 USDC, plus a 0.001 USDC platform fee.

| Check                               | Evidence                                                                                                                                                                                                                                                                     |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unpaid call                         | `HTTP 402` with a `PAYMENT-REQUIRED` header                                                                                                                                                                                                                                  |
| Payer → treasury settlement         | [`330de16c…edb934b4`](https://stellar.expert/explorer/testnet/tx/330de16ccb64fc5ddf9124023b74b7b90bf17814b6e08266d251e3eaedb934b4), successful in ledger 5479835. The treasury `GAM6…PBFQ` USDC balance went from 0 to 0.0110000                                             |
| `service_request` settled row       | `status=3 (SETTLED)`, `provider_status_code=200`, `provider_amount=100000`, `fee_amount=10000`, `total_amount=110000`, `payer=GCZH5LHQ…CENN`, `tx_hash=330de16c…`                                                                                                            |
| Provider failure without settlement | Provider stopped: `502 {"charged":false}`, row `status=4 (PROVIDER_FAILED)`, `failure_reason=connect ECONNREFUSED …:4100`, no `tx_hash`. Provider `--fail`: `502`, row `PROVIDER_FAILED`, `provider_status_code=500`, no `tx_hash`. The treasury balance stayed at 0.0110000 |
| Insecure endpoint without the flag  | Gateway started without `GATEWAY_ALLOW_INSECURE_PROVIDER_URLS`: payment verified, then forwarding was refused (`Provider endpoint must use HTTPS …`). Row `PROVIDER_FAILED`, not charged                                                                                     |
| Signature tampering                 | Sample provider returned `401 invalid_signature` for a changed body and `401 invalid_signature_encoding` for a changed signature. A correctly signed request returned `200`                                                                                                  |
| MCP paid tool                       | `premium_echo` returned `{"echoed":"hello from MCP"}` with `paymentResponse.success=true`, tx [`88dc6e90…f03008`](https://stellar.expert/explorer/testnet/tx/88dc6e90d58b81d58e569432b22b6324f87078b8d4d7396bf93261cad5f03008)                                               |

`env-cmd` lets `backend/.env` override shell variables. To point the scripts at a non-default backend URL, run them with `npx env-cmd --no-override`, for example `APP_URL=http://localhost:3002 npx env-cmd --no-override ts-node src/scripts/x402/pay-service.ts echo`.

If facilitator credentials, testnet USDC, or a reachable provider host are unavailable, record the missing prerequisite rather than substituting a fake settlement. Automated verification remains:

```bash
pnpm --filter @zennomi/steai-provider-kit test
pnpm --filter @steai/backend typecheck
pnpm --filter @steai/backend lint:ci
pnpm --filter @steai/backend test
pnpm --filter @steai/backend build
pnpm --filter @steai/frontend typecheck
pnpm --filter @steai/frontend lint:ci
pnpm --filter @steai/frontend build
```
