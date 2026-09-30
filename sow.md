**INSTAWARD - STATEMENT OF WORK**

**30-Day Scoped Engagement**

# **1. Project & Team Information**

| **Project Name** | Stellar AI Service Gateway |
| --- | --- |
| **Builder / Team Name** |  |
| **Primary Contact** |  |
| **Project’s Github** |  |
| **Ambassador Chapter** | Vietnam |
| **Ambassador Chapter Lead** | Tiffany Hoang |
| **Date Submitted** |  |
| **Suggested Sprint Start Date** |  |
| **Wallet address** |  |

# **2. Instawards Overview & Intent**

**2.1 Instawards Purpose (for Builder Context)**

*"One Stellar wallet. Every AI service your agent needs."*

AI agents increasingly depend on many external services (LLMs, search, data, finance APIs), but each service still requires its own account, API key, pricing model and billing flow. Stellar AI Service Gateway is a payment and discovery layer that lets an AI agent discover, compare, call and pay for third-party AI services with one Stellar wallet holding USDC, using the x402 agentic payment standard. Providers list their API once and get paid in USDC on Stellar without building accounts or billing for agents.

This Instaward funds the testnet MVP of the full loop: provider listing → agent discovery (MCP / OpenAPI / x402 Bazaar) → pay-per-request with x402 on Stellar → revenue split and batch payout to providers. Completion is verifiable through a deployed gateway on Stellar Testnet, public repositories, automated tests, and Stellar Expert (testnet) links for settlement and payout transactions.

# **3. Problem Statement & Objective**

| **Problem Being Addressed** | AI agents need to buy services from many providers, but today every provider has a separate API, account, authentication and payment flow (credit cards, prepaid credits, monthly plans). An autonomous agent cannot sign up, pass KYC or hold a credit card for every service, so builders hard-code a few API keys and pay upfront. On the other side, small AI/API providers have no simple way to sell per-request to agents. Stellar already offers the primitives for machine-to-machine payments (USDC, sub-cent fees, fast finality, x402 with fee-sponsored facilitators), but there is no application layer that turns these primitives into a marketplace where agents can discover services and pay for them automatically with one wallet. |
| --- | --- |
| **Objective for this Instaward** | **1. How the Gateway works (end-to-end flow):**<br>**Provider lists service** (schema, USDC price, Stellar payout wallet) → **Agent discovers** it via MCP / OpenAPI / x402 Bazaar → **Agent invokes** and signs an x402 payment (auth entry, no XLM needed) → **Gateway verifies payment → forwards to provider → validates response → settles** (agent only pays on success) → **Double-entry ledger** splits provider payable and gateway fee → **Batch USDC payout** to providers on Stellar.<br><br>**2. 30-Day Instaward scope (Stellar Testnet only; stack: NestJS backend + Next.js web app, TypeScript):**<br>• **Gateway Core & x402 Payment Proxy (NestJS):** Provider onboarding, service catalog, x402 `exact` payments on `stellar:testnet` via OpenZeppelin Channels facilitator, verify → execute → settle flow with idempotency and signed requests to providers.<br>• **Revenue Split, Ledger & Payout:** Double-entry ledger, take-rate, batch USDC payouts (≤100 ops/tx) and on-chain reconciliation via Stellar RPC.<br>• **Agent Discovery, Wallet Bridge & Web App:** Remote MCP server with meta-tools, `npx` Local Wallet Bridge with client-side spending limits, OpenAPI 3.1 catalog, x402 Bazaar endpoint, and a Next.js Provider Portal + Service Explorer.<br>• **Testnet Deployment, Sample Services & Smoke Tests:** Public testnet deployment with 2–3 listed sample services, end-to-end tests from real agent hosts, demo video and documentation. |

# **4. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1 In-Scope Deliverables**

| **Deliverable** |
| --- |
| **1. Gateway Core & x402 Payment Proxy**<br>**Description:** NestJS backend (TypeScript, Node.js 24) with PostgreSQL (Drizzle) data model for providers, services and requests, in a pnpm/Turborepo monorepo shared with the Next.js web app. Provider onboarding REST API (`POST /v1/providers/services`) with Stellar wallet sign-in (challenge → signature → JWT): metadata, endpoint, JSON Schema 2020-12 input/output, fixed USDC price per request and Stellar payout address (validated address + USDC trustline check), endpoint ownership verification via `/.well-known` token. Paid invoke route `POST /v1/services/:serviceId/invoke` using `@x402/express` (wrapped as a NestJS middleware) + `@x402/stellar` (`exact` scheme, `stellar:testnet`) with OpenZeppelin Channels as facilitator and `payTo` = Gateway Treasury. Implements the x402 v2 flow verify → idempotency claim → forward to provider signed with HTTP Message Signatures (RFC 9421, Ed25519) → validate response against output schema → settle only on success, with the request state machine (`RECEIVED → VERIFIED → CLAIMED → UPSTREAM_OK/FAILED → SETTLED/SETTLE_FAILED/SETTLE_UNKNOWN`) and per-payer concurrency limits.<br>**Why this matters:** This is the trust core of the product: agents only pay when a service actually succeeds, duplicate requests are never double-charged, and providers can cryptographically verify that traffic comes from the Gateway. |
| **2. Revenue Split, Ledger & Batch Payout**<br>**Description:** Configurable take-rate (default 10%) added on top of the provider price so the agent sees one total price in the 402 challenge. Every successful settlement writes double-entry ledger records (`agent_payment` → `provider_payable` + `gateway_revenue`) with tx hash, payer, service and request ID. A `pg-boss` payout worker (separate NestJS worker process) batches USDC classic `Payment` operations (up to 100 per transaction) to provider wallets on a schedule or threshold. A reconciler reads USDC SAC `transfer` events via Stellar RPC `getEvents` to match the ledger with on-chain inflows/outflows and resolve `SETTLE_UNKNOWN` requests. Provider endpoint to view pending balance and payout history with tx hashes.<br>**Why this matters:** Turns single x402 payments into a working two-sided marketplace business model on Stellar, with low network cost (one tx for up to 100 payouts) and transparent, auditable money flow for providers. |
| **3. Agent Discovery Layer, Local Wallet Bridge & Next.js Web App**<br>**Description:** Stateless Remote MCP server inside the NestJS app (Streamable HTTP, MCP spec `2026-07-28`, TypeScript SDK v2) exposing three meta-tools: `search_services` (Postgres full-text + `pgvector` hybrid search), `describe_service` and paid `invoke_service` via `@x402/mcp`. An `npx @stellar-gateway/mcp` Local Wallet Bridge (stdio) so common MCP hosts (Claude Desktop, Cursor) can pay automatically: holds the testnet signer, handles 402 challenges and enforces client-side spending policy (`MAX_PRICE_PER_CALL`, `DAILY_BUDGET`, category allowlist). HTTP catalog for custom agent frameworks: `GET /openapi.json` (OpenAPI 3.1 with `x-payment-info`), `GET /v1/services` and x402 Bazaar `GET /discovery/resources`. Next.js web app (App Router, Tailwind + shadcn/ui): **Provider Portal** (Stellar wallet sign-in via Freighter / Stellar Wallets Kit, service listing form, domain & trustline verification status, pending balance and payout history with Stellar Expert links) and public **Service Explorer** (browse services, schema, price, reputation, copy-paste MCP bridge / `@x402/fetch` setup) plus agent onboarding docs.<br>**Why this matters:** Discovery is what makes the gateway useful to agents. Using open standards (MCP, OpenAPI, x402 Bazaar) instead of a proprietary format lets any agent framework plug in with one Stellar wallet and no per-provider integration, while the web app gives providers self-serve onboarding and gives developers a place to find services. |
| **4. Stellar Testnet Deployment, Sample Services, Smoke Tests & Handover**<br>**Description:** Deploy the NestJS API/worker, Next.js web app and database to a public environment connected to Stellar Testnet. List 2–3 sample services to solve cold start (e.g. LLM via OpenRouter, web search via Tavily/Exa). Run end-to-end smoke tests: agent pays and receives a result, provider failure is not settled, duplicate request is not double-charged, batch payout reaches provider wallets, reconciler matches ledger with on-chain events. Test from Claude Desktop/Cursor (via Wallet Bridge) and a LangGraph/`@x402/fetch` script. Provide the RFC 9421 verification middleware for providers (npm package) and an onboarding guide (testnet wallet, USDC trustline, Friendbot + Circle faucet). Record a Loom demo (< 5 mins) and publish README, architecture diagram and runbook.<br>**Why this matters:** Proves the complete agent-to-provider payment loop works on Stellar with verifiable on-chain evidence and gives early agent developers and providers a working environment to try. |
| **Out-of-Scope (Explicitly Not Included)**<br>Mainnet deployment or handling real funds; legal/licensing review of the merchant-of-record model, KYC/AML for providers or agents; third-party security audit; MPP (Machine Payments Protocol) Charge/Session support; `upto` / usage-based pricing and streaming (SSE) responses; long-running async jobs (MCP Tasks); Soroban on-chain registry or splitter contract; smart-account (`C...`) wallets with on-chain spending-limit policies and passkeys; OAuth 2.1 agent identity; mTLS for enterprise providers; automated dispute resolution and refunds (manual only); provider analytics dashboard; Python/Go SDKs; mobile app; fiat on/off-ramp. |

**4.2 Deliverable-Aligned Budget Request**

| **Category** | **Amount** | **%** | **Description**  *(link to the deliverable above)* |
| --- | ---: | ---: | --- |
| **Gateway core & x402 payment proxy** | 1500 | 30% | Deliverable 1: NestJS gateway, Postgres data model, provider onboarding API with wallet sign-in, domain & trustline verification, x402 paid invoke route (OZ Channels testnet), idempotency, RFC 9421 signing, response validation, state machine, unit/integration tests. |
| **Revenue split, ledger & batch payout** | 1000 | 20% | Deliverable 2: Take-rate pricing, double-entry ledger, `pg-boss` batch payout worker (NestJS worker process), Stellar RPC reconciler, provider balance/payout history API. |
| **Agent discovery, wallet bridge & Next.js web app** | 1500 | 30% | Deliverable 3: Remote MCP server (NestJS) with meta-tools and hybrid search, `@x402/mcp` paid tool, `npx` Local Wallet Bridge with spending limits, OpenAPI 3.1 catalog, x402 Bazaar endpoint, Next.js Provider Portal and Service Explorer. |
| **Testnet deployment, smoke tests & handover** | 1000 | 20% | Deliverable 4: Hosting on testnet (Next.js on Vercel, NestJS API/worker containers, managed Postgres), 2–3 sample services, end-to-end smoke tests, provider verify middleware, onboarding guide, demo video, docs and runbook. |
| **TOTAL** | **5000** | **100%** |  |

# **5. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| **Week** | **Planned Work & Expected Output** |
| --- | --- |
| **Week 1** | **Gateway Core, Catalog & x402 Payments**<br>1. Planned Work: Scaffold pnpm/Turborepo monorepo (`apps/api` NestJS, `apps/web` Next.js, `packages/shared`, `packages/db`, `packages/mcp-bridge`), PostgreSQL 17 + `pgvector` + Drizzle schema (`providers`, `services`, `requests`, `ledger_entries`, `payouts`). Build NestJS provider onboarding API with Stellar wallet sign-in, address/trustline check and `/.well-known` endpoint verification. Integrate `@x402/express` (as NestJS middleware) + `@x402/stellar` with OpenZeppelin Channels testnet facilitator, dynamic price per service from DB, Treasury `payTo`. Spike `@x402/mcp` compatibility with MCP SDK v2.<br>2. Expected Output: A provider can list a service and an agent script using `@x402/fetch` can pay a 402 challenge in USDC on Stellar Testnet. |
| **Week 2** | **Payment-Safe Proxy, Ledger & Payout**<br>1. Planned Work: Implement verify → idempotency claim → RFC 9421-signed forward → output schema validation → settle-on-success, request state machine, failure handling (timeout/5xx/invalid schema not settled, `SETTLE_UNKNOWN`), per-payer concurrency limits. Implement take-rate, double-entry ledger, `pg-boss` batch payout worker (NestJS worker process, ≤100 ops/tx) and Stellar RPC `getEvents` reconciler.<br>2. Expected Output: Paid requests are settled only on success, ledger balances correctly, and a batch payout transaction to provider wallets is visible on Stellar Expert (testnet). Unit and integration tests passing. |
| **Week 3** | **Agent Discovery, Wallet Bridge & Next.js Web App**<br>1. Planned Work: Build stateless Remote MCP server in NestJS (Streamable HTTP) with `search_services` (hybrid search), `describe_service`, paid `invoke_service` via `@x402/mcp`. Build `npx @stellar-gateway/mcp` stdio bridge that signs x402 payments and enforces `MAX_PRICE_PER_CALL` / `DAILY_BUDGET` / category allowlist. Publish `GET /openapi.json` with `x-payment-info`, `GET /v1/services` and Bazaar `GET /discovery/resources`. Build Next.js Provider Portal (wallet sign-in, service listing form, verification status, balance & payout history) and Service Explorer.<br>2. Expected Output: Claude Desktop / Cursor can search, describe and pay for a service through the bridge; OpenAPI and Bazaar endpoints return the full catalog; a provider can self-onboard through the web portal. |
| **Week 4** | **Testnet Deployment, Smoke Tests & Handover**<br>1. Planned Work: Deploy Next.js web app (Vercel), NestJS API and worker (containers) and database to a public environment on Stellar Testnet. List 2–3 sample services (LLM via OpenRouter, search via Tavily/Exa). Run end-to-end smoke tests (success, provider failure, duplicate request, budget rejection, batch payout, reconciliation). Package RFC 9421 verify middleware for providers, write onboarding guide, README, architecture diagram and runbook, record Loom demo (< 5 mins).<br>2. Expected Output: Live testnet MVP, Stellar Expert links for settlements and payouts, test report, demo video and final documentation. |

# **6. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1 Planned Evidence to Be Submitted**

| **Deliverable** | **Evidence Type**  (link, repo, demo, screenshot, doc, tx hash, etc.) | **Description** |
| --- | --- | --- |
| **1. Gateway core & x402 payment proxy** | Source repository, automated test report, Stellar Expert testnet tx links, screenshots | Reviewer can inspect the provider onboarding API, a listed service, a successful x402 settlement tx on testnet, and test cases proving failed provider calls are not charged. |
| **2. Revenue split, ledger & batch payout** | Source repository, ledger export (CSV/screenshot), Stellar Expert testnet payout tx link, reconciler log | Reviewer can see the fee split per request, one batch payout transaction paying multiple provider wallets, and reconciler output matching the ledger with on-chain events. |
| **3. Agent discovery, wallet bridge & Next.js web app** | npm package link, MCP server URL, `/openapi.json` & `/discovery/resources` URLs, live Provider Portal & Service Explorer URL, screen recording | Reviewer can see an AI agent (Claude Desktop / Cursor) searching the catalog, paying for a service and receiving the result, a budget-limit rejection, and a provider listing a service and viewing payouts in the web portal. |
| **4. Testnet deployment, smoke tests & handover** | Live URL, smoke test report, Loom demo (< 5 mins), README / architecture diagram / runbook, provider onboarding guide | End-to-end proof on Stellar Testnet from listing to agent payment to provider payout, with documentation for providers and agent developers. |

**6.2 Evidence Verification Checklist (Ambassador Use)**

For each deliverable, the Ambassador Chapter Lead will assess whether evidence is present and sufficient.

| **Deliverable** | **Present** | **Partial** | **Missing** | **Comments** |
| --- | --- | --- | --- | --- |
| Deliverable 1 | ☐ | ☐ | ☐ |  |
| Deliverable 2 | ☐ | ☐ | ☐ |  |
| Deliverable 3 | ☐ | ☐ | ☐ |  |
| Deliverable 4 | ☐ | ☐ | ☐ |  |

# **7. Target Customer Profile**

**7.1 Customer Target**

Describe detail target user that your project solving, must be specific about the type of users

| **Customer Target** |
| --- |
| **Target Customer Profile Description** *(Who are you building for? - Be specific.)*<br>**Primary Target (Buyers):** Developers and small teams building AI agents with Claude Desktop, Cursor, LangGraph or the OpenAI Agents SDK whose agents need 3+ external services (LLMs, web search, data/finance APIs) and who currently manage a separate API key, account and prepaid balance for each provider.<br>**Secondary Target (Sellers):** Independent AI/API providers and small SaaS teams (LLM wrappers, search/scraping, data and crypto analytics APIs) who want to sell per-request to AI agents without building account signup, billing and card payments, and who are open to receiving USDC on Stellar.<br><br>**Key Hypotheses**<br>**Description** *(What are your core assumptions about the problem and your solution?)* |
| **Hypothesis 1 (Problem):** Agent developers spend significant time integrating and funding many separate provider accounts, and this blocks truly autonomous agents from using new services on demand.<br>**Hypothesis 2 (Solution):** One Stellar wallet with USDC plus a single MCP/HTTP entry point, where the agent pays per request only on success, is enough for developers to switch at least part of their service usage to the gateway.<br>**Hypothesis 3 (Seller):** Small API providers will list a service if onboarding takes under 15 minutes and they receive USDC payouts without building their own billing.<br>**Hypothesis 4 (Trust):** Client-side spending limits (max price per call, daily budget) are a required condition for developers to let an agent pay autonomously. |

**7.2 Customer Discovery Activities**

Describe detail target user that your project solving, must be specific about the type of users

| Customer Discovery Activities |
| --- |
| **Customer Discovery Activities**  *Describe how your team shape type of users using your project, include the research, evidence (interviews, survey, etc)*<br>• Structured interviews with 5 AI agent developers in the Vietnam Web3/AI builder community about which paid services their agents use, how they manage API keys/billing, and their willingness to pay per request in USDC.<br>• Interviews with 3 independent API/AI service providers about listing requirements, pricing and payout expectations.<br>• Google Form survey (~15 respondents) on multi-provider API friction, acceptable fee (take-rate) and spending-control requirements for autonomous agents.<br>• Desk research on existing x402 / MPP ecosystems (x402 Bazaar, MCP Registry, MPPScan) to benchmark service categories and price points. |

**7.3 Key Learnings & Evidence**

**7.3.1 Validated / Invalidated Assumptions**

**Note:** Summarize what has been confirmed or disproven through the discovery activities above.

**7.3.2 Supporting Evidence**

Evidence should be clear, verifiable, and reviewable by the Ambassador Chapter Lead with minimal technical expertise.

| **Evidence Type** | **Description** | **Expected Outcome** |
| --- | --- | --- |
| **Loom recording of a product demo** | < 5 min walkthrough: provider lists a service → agent in Claude Desktop discovers and pays for it → provider receives batch payout on Stellar Testnet. | Reviewer understands the full flow without technical background. |
| **Prove user usages and feedback enhance**  *- Data records show that user actively use your product (database of transactions, volume, etc.), besides must have the form for user to feedback about product*  *- Real life usage (link video demo, etc)* | Export of paid requests and settlement tx hashes on testnet from beta testers; feedback Google Form linked in docs and bridge README. | 5+ beta testers, 30+ settled testnet requests, 5+ feedback responses. |
| **Google Analytics or website traffic report** | Traffic on landing/docs page and npm downloads of the Wallet Bridge package. | Baseline traffic and install numbers for the next Instaward / SCF application. |
| **Customer experience optimization plan**  *- You can list down evidence based on user experience that you have improved. Such as:*  *1st week: cut off user fee 20% 2nd week: speed up trx 1s*  *3rd week: beta test users*  *etc.* | Week 3: reduce agent setup to one `npx` command + env config. Week 4: provider onboarding under 15 minutes with guide; fix top issues reported by beta testers. | Documented before/after setup time and list of fixed friction points. |
| **Other**  *Other metrics related to develop your user base* | Number of listed services and providers; waitlist sign-ups from agent developers. | 2–3 services live, 1+ external provider interested in listing. |

**7.4 Planned Customer Development Activities**

Note: Focus on customer development

**Overall Plan**

*This is the plan for all of your instawards*

| **Deliverable** | **Planned Activity** | **Expected Outcome** |
| --- | --- | --- |
| **Deliverable 1** | Review onboarding flow and pricing model with 3 independent API providers. | Validated listing fields, price format and endpoint verification process. |
| **Deliverable 2** | Walk providers through ledger, take-rate and payout history. | Confirmed acceptable take-rate and payout frequency; feedback on the merchant-of-record model. |
| **Deliverable 3** | Beta test MCP discovery and Wallet Bridge with 5 agent developers. | Feedback logs on tool selection, spending limits and setup friction. |
| **Deliverable 4** | Open testnet beta for the Vietnam builder community and share demo. | 30+ settled testnet requests, 5+ feedback responses, waitlist for mainnet. |

**Detailed plan breakdown for this instaward**

| **Timeline** | **Planned Activity** | **Expected Outcome** | **Tied to Deliverable** |
| --- | --- | --- | --- |
| **Week 1-2** | Interview 5 agent developers and 3 API providers; run survey; review onboarding form, pricing and payout design with providers. | Validated problem, listing requirements, acceptable take-rate and payout expectations. | Deliverable 1 & 2 |
| **Week 3-4** | Onboard 5 beta testers to the MCP server and Wallet Bridge on testnet; collect feedback via form and walkthrough sessions; iterate on setup and docs. | Settled testnet transactions from beta testers, feedback logs, and a prioritized improvement list. | Deliverable 3 & 4 |

# **8. Next-Step Alignment**

**8.1. Anticipated Next Step After Completion**

After this Instaward, the most likely next step is:

☐ Apply to SCF Build Award

☐ Continue development independently

☐ Apply for a follow-on Instaward (if eligible)

☐ Seek other ecosystem support (Stellar × CV Labs Accelerator, B2B wallet integration)

☐ Other

# **9. Instawards Constraints Acknowledgement**

By submitting this SOW, the Builder acknowledges:

☐ This scope will be completed within 30 days or less.

☐ Instawards support execution, not open-ended exploration.

☐ A project may receive no more than two follow-on Instawards.

☐ Each Instaward is capped at $5,000.

☐ Total Instawards funding may not exceed $15,000.

# **10. Submission Confirmation**

Once finalized, this Statement of Work will be submitted by the Ambassador Chapter Lead via the Instawards Airtable submission form for review and approval.
