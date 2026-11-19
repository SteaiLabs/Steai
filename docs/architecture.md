# Architecture — Stellar AI Service Gateway (Steai)

Stellar **Testnet** MVP. *One Stellar wallet. Every AI service your agent needs.* Agents discover third-party AI services and pay per successful request in USDC with x402; providers list an API once and receive batch USDC payouts. A rendered version of this page is available in the web app at <https://steai.zenno.moe/docs/architecture>.

## System context

```mermaid
flowchart LR
  subgraph Access["Access layer"]
    Agent["AI agent<br/>Claude Desktop · Cursor · custom framework"]
    Bridge["Wallet bridge<br/>@zennomi/steai-wallet-bridge<br/>local stdio MCP + Testnet key + spending ledger"]
    Web["Web app (Next.js)<br/>Service Explorer · guides · Provider Portal"]
    Provider["Provider<br/>(Freighter wallet)"]
  end
  subgraph Payment["Payment layer"]
    API["Gateway API (NestJS)<br/>catalog · OpenAPI · Bazaar · x402 paid endpoint"]
    Facilitator["OpenZeppelin Channels<br/>x402 facilitator (verify / settle, fee sponsor)"]
    PAPI["Provider API<br/>verifies gateway signature<br/>@zennomi/steai-provider-kit"]
  end
  subgraph Settlement["Settlement layer"]
    DB[("Postgres<br/>services · requests · payouts · reconciliation")]
    Redis[("Redis<br/>BullMQ · cache · rate limits")]
    Worker["Background worker<br/>recovery · reconciliation · batch payouts"]
    Stellar["Stellar Testnet<br/>USDC SAC · treasury · RPC"]
  end

  Agent -- MCP stdio --> Bridge
  Agent -. plain x402 HTTP .-> API
  Bridge -- REST catalog + x402 --> API
  Web -- REST / SEP-10 --> API
  Provider -- sign in, list, verify domain --> Web
  API -- verify / settle --> Facilitator
  Facilitator -- USDC transfer payer→treasury --> Stellar
  API -- signed request --> PAPI
  API --- DB
  API --- Redis
  Worker --- DB
  Worker --- Redis
  Worker -- RPC proofs, batch payouts --> Stellar
```

| Component | Code | Runtime (public Testnet) |
| --- | --- | --- |
| Gateway API | `backend/src/main.ts`, `backend/src/api/*` | <https://api-steai.zenno.moe> (PM2 `[steai] api`) |
| Background worker | `backend/src/background.ts`, `backend/src/background/*` | PM2 `[steai] worker` (no HTTP) |
| Web app | `frontend/` | <https://steai.zenno.moe> (PM2 `[steai] ui`) |
| Sample providers | `backend/src/scripts/dev/sample-provider.ts` + VPS HTTPS wrapper | `https://217.216.35.43:4100` (`/echo`, `/chat`, `/fail`) |
| Wallet bridge (MCP) | `packages/wallet-bridge/` | runs on the agent's machine (`npx -y @zennomi/steai-wallet-bridge@0.1.0`) |
| Provider verification library | `packages/provider-kit/` | inside each provider's API |
| Database / queue | Postgres, Redis | VPS (shared instances, `steai` DB, `steai:` Redis prefix) |

## Paid request lifecycle

```mermaid
sequenceDiagram
  autonumber
  participant A as Agent (MCP client)
  participant B as Wallet bridge
  participant G as Gateway API
  participant F as OZ Channels facilitator
  participant P as Provider API
  participant S as Stellar Testnet

  A->>B: call_service {slug, input, maxPrice}
  B->>B: policy check (max per call, daily budget, category) + durable reservation
  B->>G: POST /v1/gateway/services/:slug/call (Idempotency-Key, X-Steai-Result-Token)
  G-->>B: 402 PAYMENT-REQUIRED (amount = price + fee, payTo = treasury, USDC, stellar:testnet)
  B->>B: validate challenge vs. approved price/asset/network, persist signing intent, sign auth
  B->>G: POST … PAYMENT-SIGNATURE
  G->>F: verify authorization
  G->>G: idempotency, per-payer concurrency, request row
  G->>P: POST endpoint + X-Steai-Key/Timestamp/Request-Id/Signature
  alt provider 2xx JSON within timeout
    P-->>G: JSON result
    G->>F: settle
    F->>S: USDC transfer payer → treasury (fees sponsored)
    G->>S: confirm transfer proof (RPC)
    G-->>B: 200 result + PAYMENT-RESPONSE (tx hash)
    B-->>A: success, charged, explorer link, untrusted provider data
  else provider error / timeout / invalid output
    G-->>B: 424 {status: provider_failed|provider_timeout, charged: false}
    B-->>A: not_charged (reservation released)
  else settlement outcome unclear
    G-->>B: 202 pending (charged: unknown)
    B-->>A: pending — recover with the same reservationId only
    Note over G,S: worker settlement-recovery decides from on-chain proof
  end
```

## Money flow and settlement

```mermaid
flowchart LR
  Payer["Agent wallet<br/>pays price + fee"] -->|x402 settle| Treasury["Gateway treasury"]
  Treasury -->|batch payout ≤100 ops/tx| P1["Provider wallet A"]
  Treasury -->|same transaction| P2["Provider wallet B"]
  Treasury -. platform fee stays .-> Treasury
```

- **Fee split.** `PLATFORM_FEE_BPS` (default 1000 = 10%) is added to the provider price; the agent sees one total. Each request stores provider share, platform fee, total and transaction hash.
- **Recovery.** `settlement-recovery` (60 s) resolves `SETTLE_UNKNOWN` / `SETTLING` rows from on-chain proof only; nothing is guessed.
- **Reconciliation.** `reconciliation` (10 min) and `pnpm --filter @steai/backend reconcile:run --csv …` match records and payout batches to on-chain USDC transfers.
- **Payouts.** `payout-threshold` (every 60 s, pays when eligible total ≥ `PAYOUT_THRESHOLD_AMOUNT`, default 0.05) and `payout-schedule` (`PAYOUT_INTERVAL_MS`, default 5 min) group eligible MATCHED requests per payout wallet into one Stellar transaction (memo `steai-payout:<batch>`), up to 100 operations.

## Trust boundaries and secrets

| Secret | Where it lives | Never |
| --- | --- | --- |
| Agent wallet seed | `~/.steai/wallet.key` (0600) on the agent's machine | in MCP config, CLI args, env, or the backend |
| Gateway signing key (`GATEWAY_SIGNING_SECRET`) | backend `.env` (0600) on the VPS | shared with providers (they get the public key from `/v1/gateway/info`) |
| Treasury key (`TREASURY_SECRET_KEY`) | backend `.env`; used only by the worker for payouts | in the API response or logs |
| SEP-10 signing key, JWT secrets, OZ Channels key | backend `.env` | committed to Git |
| Sample LLM upstream key | VPS `~/app/steai-demo/mock-config.json` (0600) | in Git, logs or responses |

- Providers trust only requests signed by the gateway key; agents treat catalog and provider content as untrusted data.
- Provider failures return **424** (not 502/504) so CDN proxies (Cloudflare) cannot replace the JSON outcome and drop `X-Steai-Request-Id`.
- The gateway holds provider earnings in the treasury until the next batch. Testnet only: no custody, legal or mainnet claims.

## Open standards

- [x402 v2](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md) exact scheme on `stellar:testnet`, settled through [OpenZeppelin Channels](https://channels.openzeppelin.com/x402/testnet).
- [Model Context Protocol](https://modelcontextprotocol.io/) (stdio) — tools `search_services`, `get_service`, `call_service`, `wallet_status`.
- OpenAPI 3.1 catalog — <https://api-steai.zenno.moe/v1/catalog/openapi.json>; x402 [Bazaar](https://github.com/x402-foundation/x402/blob/main/specs/extensions/bazaar.md) — <https://api-steai.zenno.moe/discovery/resources>.
- SEP-10 web authentication for providers; Circle Testnet USDC (classic asset + SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).
