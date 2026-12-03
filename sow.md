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

Stellar AI Service Gateway is a payment and discovery layer: AI agents find third-party AI services and pay per request in USDC on Stellar using the x402 standard, while providers list their API once and get paid without building accounts or billing.

This Instaward funds a Stellar Testnet MVP of the full loop (provider listing → agent discovery → pay-per-request → revenue split → provider payout), verifiable through a live web app, public repositories, automated tests and Stellar Expert transaction links.

# **3. Problem Statement & Objective**

| **Problem Being Addressed** | Every service an AI agent uses (LLMs, search, data, finance APIs) requires its own account, API key, pricing and payment method (cards, prepaid credits, subscriptions). An autonomous agent cannot sign up or hold a card for each one, so developers hard-code a few keys and prepay. Small API providers, in turn, have no simple way to sell per request to agents. Stellar already has the payment rails for this (USDC, very low fees, fast settlement, x402 with fee-sponsored transactions) but no application layer that turns them into a marketplace agents can use with one wallet. |
| --- | --- |
| **Objective for this Instaward** | **1. End-to-End Flow:**<br>**Provider Lists a Service** (description, USDC price, payout wallet) → **Agent Discovers It** (MCP or public catalog) → **Agent Calls & Pays** with x402 (USDC only, no XLM needed) → **Gateway Returns the Result** (charged only on success) → **Revenue Split** (provider share + platform fee) → **Batch USDC Payout** to providers.<br><br>**2. 30-Day Scope (Stellar Testnet only; NestJS backend + Next.js web app), 4 layers:**<br>• *Payment Layer* — Gateway core & x402 payments (Deliverable 1)<br>• *Settlement Layer* — Revenue split, ledger & payout (Deliverable 2)<br>• *Access Layer* — Agent discovery, wallet bridge & web app (Deliverable 3)<br>• *Validation Layer* — Testnet deployment, sample services & smoke tests (Deliverable 4) |

# **4. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1 In-Scope Deliverables**

| **Deliverable** |
| --- |
| **1. Gateway Core & x402 Payments**<br>**Description:** NestJS backend and database for providers, services and requests. Providers sign in with a Stellar wallet and list a service (description, input/output format, fixed USDC price, payout wallet); the gateway checks that the wallet can receive USDC and that the provider owns the API domain. Agents call every service through one paid endpoint: check payment → forward the request to the provider with a gateway signature → validate the response → complete the payment only on success. Duplicate requests are never charged twice and parallel requests per payer are limited. Payments use the OpenZeppelin Channels facilitator, which covers network fees.<br>**Why this matters:** Agents pay only for results they receive, and providers can trust that traffic and payments come from the gateway. |
| **2. Revenue Split, Ledger & Batch Payout**<br>**Description:** A configurable platform fee (default 10%) is added to the provider price, so the agent sees one total price. Each successful payment is recorded with its provider share, platform fee and Stellar transaction link. A background worker pays providers in batches (up to 100 payouts per Stellar transaction) on a schedule or balance threshold, and a reconciliation job matches records against on-chain USDC transfers. Providers see their pending balance and payout history.<br>**Why this matters:** Turns single payments into a two-sided marketplace with minimal network cost and an auditable money flow. |
| **3. Agent Discovery, Wallet Bridge & Next.js Web App**<br>**Description:** MCP server with three tools: search services, view service details, call a paid service. A one-command wallet bridge lets Claude Desktop / Cursor pay automatically from the agent's Stellar wallet within spending limits (max price per call, daily budget, allowed categories). The catalog is also published as OpenAPI and x402 Bazaar for custom agent frameworks. Next.js web app: **Provider Portal** (sign in with Freighter or other Stellar wallets, list services, see verification status, balance and payouts with Stellar Expert links) and public **Service Explorer** (browse services, prices and ratings, copy setup instructions) with guides for agent developers.<br>**Why this matters:** Open standards let any agent framework plug in with one wallet and no per-provider integration; the web app makes provider onboarding self-serve. |
| **4. Stellar Testnet Deployment, Sample Services, Smoke Tests & Handover**<br>**Description:** Deploy backend, web app and database publicly on Stellar Testnet with 2–3 sample services (e.g. LLM, web search). Run end-to-end smoke tests from Claude Desktop / Cursor and a custom agent script: successful paid call, failed provider call not charged, duplicate request not charged twice, over-budget call blocked, batch payout received, records reconciled. Hand over a provider verification library, onboarding guide (testnet wallet, USDC, test funds), documentation, architecture diagram, runbook and a screenshot walkthrough of the demo.<br>**Why this matters:** Proves the full loop on Stellar with on-chain evidence and gives early developers and providers a working environment. |
| **Out-of-Scope (Explicitly Not Included)**<br>Mainnet and real funds; legal/licensing review of the gateway holding provider funds; KYC/AML; third-party security audit; MPP (Machine Payments Protocol); usage-based pricing, streaming responses and long-running jobs; on-chain Soroban registry or revenue-split contract; smart-account wallets with passkeys or on-chain spending limits; agent identity beyond wallet payments; automated disputes and refunds (manual only); provider analytics dashboard; Python/Go SDKs; mobile app; fiat on/off-ramp. |

**4.2 Deliverable-Aligned Budget Request**

| **Category** | **Amount** | **%** | **Description**  *(link to the deliverable above)* |
| --- | ---: | ---: | --- |
| **Gateway core & x402 payments** | 1500 | 30% | Deliverable 1: backend, provider onboarding and verification, paid endpoint with charge-on-success, tests. |
| **Revenue split, ledger & batch payout** | 1000 | 20% | Deliverable 2: platform fee, payment records, payout worker, reconciliation. |
| **Agent discovery, wallet bridge & Next.js web app** | 1500 | 30% | Deliverable 3: MCP server, wallet bridge, open catalog, Provider Portal and Service Explorer. |
| **Testnet deployment, smoke tests & handover** | 1000 | 20% | Deliverable 4: hosting, sample services, smoke tests, verification library, guides, demo and docs. |
| **TOTAL** | **5000** | **100%** |  |

# **5. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| **Week** | **Planned Work & Expected Output** |
| --- | --- |
| **Week 1** | **Gateway Core & x402 Payments (Deliverable 1)**<br>1. Planned Work: Set up repositories (NestJS, Next.js, shared libraries) and database. Build provider onboarding and verification. Integrate x402 on testnet via OpenZeppelin Channels. Check the x402 MCP library early to de-risk Week 3.<br>2. Expected Output: A provider lists a service and a test script pays for it in USDC on Stellar Testnet. |
| **Week 2** | **Safe Payment Flow, Ledger & Payout (Deliverables 1–2)**<br>1. Planned Work: Finish the charge-on-success flow, including provider errors, timeouts, unclear payment results and duplicate protection. Build platform fee, payment records, payout worker and reconciliation.<br>2. Expected Output: Failed calls are not charged; a batch payout is visible on Stellar Expert (testnet); unit and integration tests pass. |
| **Week 3** | **Agent Discovery, Wallet Bridge & Web App (Deliverable 3)**<br>1. Planned Work: Build the MCP server, wallet bridge with spending limits, OpenAPI / x402 Bazaar catalog, Provider Portal and Service Explorer.<br>2. Expected Output: Claude Desktop / Cursor finds, pays for and uses a service; a provider self-onboards through the portal. |
| **Week 4** | **Deployment, Smoke Tests & Handover (Deliverable 4)**<br>1. Planned Work: Deploy to a public testnet environment, list sample services, run smoke tests, write guides and docs, capture the demo screenshots.<br>2. Expected Output: Live testnet MVP, test report, Stellar Expert links, screenshot walkthrough and final documentation. |

# **6. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1 Planned Evidence to Be Submitted**

| **Deliverable** | **Evidence Type**  (link, repo, demo, screenshot, doc, tx hash, etc.) | **Description** |
| --- | --- | --- |
| **1. Gateway core & x402 payments** | Repository, test report, Stellar Expert links, screenshots | A listed service, a successful USDC payment on testnet, and tests proving failed calls are not charged. |
| **2. Revenue split, ledger & batch payout** | Repository, payment records export, Stellar Expert payout link, reconciliation report | Fee split per request, one transaction paying multiple providers, and records matching on-chain data. |
| **3. Agent discovery, wallet bridge & Next.js web app** | Wallet bridge package, MCP and catalog links, live web app URL, screenshots | An agent in Claude Desktop / Cursor paying for a service, a spending limit blocking a call, and a provider managing services and payouts in the portal. |
| **4. Testnet deployment, smoke tests & handover** | Live URL, smoke test report, screenshot walkthrough, docs / architecture diagram / runbook, onboarding guide | The full loop on testnet, reproducible by following the guides. |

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
| **Target Customer Profile Description** *(Who are you building for? - Be specific.)*<br>**Primary Target (Buyers):** Developers and small teams building agents with Claude Desktop, Cursor, LangGraph or the OpenAI Agents SDK that need 3+ external services and currently manage a separate key and prepaid balance for each.<br>**Secondary Target (Sellers):** Independent AI/API providers and small SaaS teams (LLM wrappers, search/scraping, data and crypto analytics) who want to sell per request to agents without building billing, and accept USDC on Stellar.<br><br>**Key Hypotheses**<br>**Description** *(What are your core assumptions about the problem and your solution?)* |
| **Hypothesis 1 (Problem):** Managing many provider accounts costs developers significant time and prevents agents from using new services on demand.<br>**Hypothesis 2 (Solution):** One wallet and pay-on-success per request is enough for developers to move part of their service usage to the gateway.<br>**Hypothesis 3 (Seller):** Small providers will list a service if onboarding takes under 15 minutes and payouts need no billing work.<br>**Hypothesis 4 (Trust):** Spending limits are a precondition for letting an agent pay on its own. |

**7.2 Customer Discovery Activities**

Describe detail target user that your project solving, must be specific about the type of users

| Customer Discovery Activities |
| --- |
| **Customer Discovery Activities**  *Describe how your team shape type of users using your project, include the research, evidence (interviews, survey, etc)*<br>• Interviews with 5 agent developers in the Vietnam Web3/AI community: services used, key and billing management, willingness to pay per request in USDC.<br>• Interviews with 3 API/AI providers: listing requirements, pricing and payout expectations.<br>• Google Form survey (~15 respondents): multi-provider friction, acceptable platform fee, spending-control needs.<br>• Desk research on x402 Bazaar, MCP Registry and MPPScan to benchmark service categories and prices. |

**7.3 Key Learnings & Evidence**

**7.3.1 Validated / Invalidated Assumptions**

**Note:** Summarize what has been confirmed or disproven through the discovery activities above.

**7.3.2 Supporting Evidence**

Evidence should be clear, verifiable, and reviewable by the Ambassador Chapter Lead with minimal technical expertise.

| **Evidence Type** | **Description** | **Expected Outcome** |
| --- | --- | --- |
| **Loom recording of a product demo** | The Deliverable 4 demo as a [captioned screenshot walkthrough](docs/screenshot-walkthrough.md). | Reviewer understands the full flow without technical background. |
| **Prove user usages and feedback enhance**  *- Data records show that user actively use your product (database of transactions, volume, etc.), besides must have the form for user to feedback about product*  *- Real life usage (link video demo, etc)* | Export of beta testers' paid requests with Stellar transaction links; feedback form linked in the web app. | 5+ beta testers, 30+ paid testnet requests, 5+ feedback responses. |
| **Google Analytics or website traffic report** | Web app traffic and wallet bridge downloads. | Baseline numbers for the next Instaward / SCF application. |
| **Customer experience optimization plan**  *- You can list down evidence based on user experience that you have improved. Such as:*  *1st week: cut off user fee 20% 2nd week: speed up trx 1s*  *3rd week: beta test users*  *etc.* | Week 3: agent setup reduced to one command. Week 4: provider onboarding under 15 minutes; top beta issues fixed. | Before/after setup times and a list of fixed friction points. |
| **Other**  *Other metrics related to develop your user base* | Listed services and providers; agent developer waitlist. | 2–3 services live, 1+ external provider interested. |

**7.4 Planned Customer Development Activities**

Note: Focus on customer development

**Overall Plan**

*This is the plan for all of your instawards*

| **Deliverable** | **Planned Activity** | **Expected Outcome** |
| --- | --- | --- |
| **Deliverable 1** | Review onboarding and pricing with 3 providers. | Validated listing fields, price format and domain verification. |
| **Deliverable 2** | Walk providers through fee split and payouts. | Agreed platform fee and payout frequency; feedback on the gateway holding funds before payout. |
| **Deliverable 3** | Beta test discovery, wallet bridge and portal with 5 developers and providers. | Feedback on search, spending limits and setup friction. |
| **Deliverable 4** | Open testnet beta to the Vietnam builder community. | Metrics in 7.3.2 and a mainnet waitlist. |

**Detailed plan breakdown for this instaward**

| **Timeline** | **Planned Activity** | **Expected Outcome** | **Tied to Deliverable** |
| --- | --- | --- | --- |
| **Week 1-2** | Run the discovery activities in 7.2 and review onboarding, pricing and payout design with providers. | Validated problem and provider requirements. | Deliverable 1 & 2 |
| **Week 3-4** | Onboard 5 beta testers on testnet; collect feedback through the form and walkthroughs; improve setup and guides. | Paid testnet transactions, feedback logs and a prioritized improvement list. | Deliverable 3 & 4 |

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
