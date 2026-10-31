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

1. Open `/dashboard/services` and sign in with Freighter.
2. Add `localhost:4100` as a provider domain.
3. Copy the displayed `verificationContent` value, then start the sample provider in a second terminal:

   ```bash
   pnpm --filter @steai/backend provider:sample -- --port 4100 --token 'steai-verification=<copied-token>' --gateway-public-key "$GATEWAY_SIGNING_PUBLIC_KEY"
   ```

4. Click **Verify now**. The domain should become **Verified**.
5. Create a service with endpoint `http://localhost:4100/echo`, price `0.01`, and the provider payout wallet.
6. Publish the draft. It should become **Active** and expose a gateway call URL.

## 4. Paid call

```bash
pnpm --filter @steai/backend x402:pay echo
```

Expected evidence:

- The first gateway attempt receives `402` and a `PAYMENT-REQUIRED` header; `@x402/fetch` retries with payment.
- The final response is `200` with the echo JSON and `PAYMENT-RESPONSE`.
- The script prints the settlement transaction and a [Stellar Expert Testnet](https://stellar.expert/explorer/testnet) link.
- The `service_request` row is `SETTLED` and records provider amount, 10% platform fee, total amount, payer, and transaction hash.

## 5. Provider failure safety

Stop the sample provider, or restart it with `--fail`, then run the payer script again:

```bash
pnpm --filter @steai/backend provider:sample -- --port 4100 --token 'steai-verification=<copied-token>' --gateway-public-key "$GATEWAY_SIGNING_PUBLIC_KEY" --fail
pnpm --filter @steai/backend x402:pay echo
```

Expected evidence: the gateway returns `502 {"charged":false}`, no `PAYMENT-RESPONSE` is emitted, and the request row is `PROVIDER_FAILED` with no transaction hash. A direct request with a tampered `X-Steai-Signature` is rejected with HTTP 401 by the sample provider.

## 6. MCP spike

```bash
pnpm --filter @steai/backend spike:x402-mcp
```

Expected evidence: the in-memory `premium_echo` tool returns a paid result and the command prints the transport, approval, and Week 3 budget findings. See [`spikes/x402-mcp-stellar.md`](./spikes/x402-mcp-stellar.md).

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
pnpm --filter @steai/provider-kit test
pnpm --filter @steai/backend typecheck
pnpm --filter @steai/backend lint:ci
pnpm --filter @steai/backend test
pnpm --filter @steai/backend build
pnpm --filter @steai/frontend typecheck
pnpm --filter @steai/frontend lint:ci
pnpm --filter @steai/frontend build
```
