# Provider onboarding guide (Stellar Testnet)

List your API on Steai and get paid in Testnet USDC per successful request. Target time: **under 15 minutes** once your API is reachable over HTTPS. The same guide is in the web app: <https://steai.zenno.moe/docs/providers>.

> Testnet only. Testnet funds have no value and Testnet can be reset. Never use a mainnet seed.

## What you need

- A Stellar wallet browser extension — [Freighter](https://www.freighter.app/) recommended (any wallet supported by Stellar Wallets Kit works).
- An HTTPS API you control (a host name or IP with a valid certificate) that accepts `POST` JSON and returns JSON.
- Node.js ≥ 20 if you use the verification library below (any language can implement the [header contract](../packages/provider-kit/README.md#header-contract)).

## 1. Testnet wallet that can receive USDC (≈3 min)

1. Install Freighter, create or import an account, then **Settings → Network → Testnet**.
2. Fund it with test XLM: Freighter's **Fund with Friendbot** button, or <https://lab.stellar.org/account/fund?network=testnet>.
3. Add the **USDC** trustline: **Manage assets → Add asset**, code `USDC`, issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (Circle Testnet).

Your payout wallet can be a different address from the one you sign in with, but it must hold this trustline: the portal refuses to publish a service whose payout wallet cannot receive USDC.

## 2. Sign in to the Provider Portal (≈1 min)

Open <https://steai.zenno.moe/dashboard/services> and connect your wallet. You sign a **SEP-10** challenge; it proves you own the address, is never submitted to the network and costs nothing.

## 3. Verify your API domain (≈3 min)

1. On **Services**, use *Verify a provider domain* and enter your API host (e.g. `api.example.com` or `api.example.com:8443`).
2. Serve the token shown by the portal:

   ```text
   GET https://api.example.com/.well-known/steai-verification.txt
   steai-verification=<token from the portal>
   ```

3. Press **Verify**. Only verified hosts can be used in service endpoints. Keep the file in place.

## 4. Accept only requests signed by the gateway (≈5 min)

```sh
npm install @zennomi/steai-provider-kit
curl -s https://api-steai.zenno.moe/v1/gateway/info   # copy "signingPublicKey"
```

```js
import { verifyGatewayRequest } from "@zennomi/steai-provider-kit";

const result = verifyGatewayRequest({
  gatewayPublicKey: process.env.STEAI_GATEWAY_PUBLIC_KEY, // pinned signingPublicKey
  method: req.method,
  url: new URL(req.url, "https://provider.example"),     // path + query are signed
  headers: req.headers,
  body: rawBodyBuffer,                                   // exact bytes, before JSON.parse
});
if (!result.ok) return reply(401, { error: result.reason });
```

Complete Node.js `http` and Express examples, the header contract and failure reasons are in the [provider-kit README](../packages/provider-kit/README.md). The default clock-skew window is 300 s; `result.requestId` is stable for one paid call and can be used to de-duplicate work.

## 5. List and publish the service (≈2 min)

**Services → New service**:

| Field | Notes |
| --- | --- |
| Name, slug | Slug is global and appears in the call URL `…/v1/gateway/services/<slug>/call` |
| Category | Free text (e.g. `llm`, `search`, `data`); agents can filter and allow-list by it |
| Description | What agents read when choosing a service |
| Input / output format | JSON examples or JSON Schema; documentation only, not enforced |
| Endpoint URL | `https://<verified host>/<path>` |
| Price | Fixed USDC per request, up to 7 decimals |
| Payout wallet | Must hold the USDC trustline |
| Timeout | Up to 120 000 ms (default 30 000) |

Save (Draft), then **Publish**. Active services appear immediately in the [Service Explorer](https://steai.zenno.moe/services), MCP `search_services`, the [OpenAPI catalog](https://api-steai.zenno.moe/v1/catalog/openapi.json) and [x402 Bazaar](https://api-steai.zenno.moe/discovery/resources). Editing an Active service returns it to Draft until you publish again.

**Pricing:** agents pay your price plus the platform fee (10%). Price 0.02 → agent pays 0.022, you earn 0.02.

## 6. Earnings and payouts

**Earnings** shows each paid request (your share, fee, Stellar Expert link), your pending balance and payout history. The worker reconciles payments with on-chain transfers and pays all providers in batches — every 5 minutes or when the pending total reaches the threshold — up to 100 payouts per Stellar transaction, each linked to Stellar Expert.

## You earn only on success

| Your response | Agent | You |
| --- | --- | --- |
| 2xx + JSON, within timeout, ≤ 1 MiB | charged | earn your price |
| non-2xx, timeout, redirect, non-JSON, too large | not charged (gateway answers 424) | nothing |
| retry of an already paid request | served from the stored result, not charged again | not called again |

## Test it yourself

Use the [agent onboarding guide](onboarding-agent.md) to call your service from Claude Desktop, Cursor or a script. Need Testnet USDC quickly? Use the [Circle faucet](https://faucet.circle.com/) or ask the team (they can send a few test USDC with `testnet:fund-usdc`).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Domain verification fails | File must be served over HTTPS at exactly `/.well-known/steai-verification.txt`, status 200, containing the `steai-verification=` line; no redirects. |
| Publish refused: wallet cannot receive USDC | Add the USDC trustline to the payout wallet (step 1). |
| Every call returns 401 from your API | Verify against the raw body bytes and the original path; check the pinned key matches `/v1/gateway/info`; sync your clock. |
| Calls succeed for you but agents are not charged | Your endpoint returned non-JSON or non-2xx; check `Content-Type: application/json`. |
