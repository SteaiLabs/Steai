# Evidence of completion — Stellar AI Service Gateway (Instaward SOW §6)

Reviewer entry point. Everything below runs on **Stellar Testnet**; every payment can be checked on Stellar Expert without technical setup.

**Try it:** web app <https://steai.zenno.moe> · API <https://api-steai.zenno.moe/health> · repository `zennomi/steai` · [screenshot walkthrough](screenshot-walkthrough.md).

## 6.1 Planned evidence → delivered

| Deliverable | Evidence | Where |
| --- | --- | --- |
| **1. Gateway core & x402 payments** | Repository (NestJS backend, provider onboarding with SEP-10 sign-in, domain verification, USDC-receivability check, one paid endpoint with gateway-signed forwarding and charge-on-success, idempotency, per-payer concurrency limit, OZ Channels facilitator) | `backend/`, [gateway contract](../backend/src/api/gateway/README.md) |
| | Listed services | [Service Explorer](https://steai.zenno.moe/services) · [API catalog](https://api-steai.zenno.moe/v1/services) |
| | Successful USDC payment on Testnet | [8f561ebc…](https://stellar.expert/explorer/testnet/tx/8f561ebcdc25e0f5ed6edbc3e8c66478b3ab2773d8aa560aebd7bfea60b58b69) (public deployment), first ever [330de16c…](https://stellar.expert/explorer/testnet/tx/330de16ccb64fc5ddf9124023b74b7b90bf17814b6e08266d251e3eaedb934b4) |
| | Tests proving failed calls are not charged | Unit tests (backend 728 tests) + live: [test report §2](week-4-test-report.md#sow-smoke-scenarios), [Week 2 cases](week-2-runbook.md#live-evidence--2026-11-03) |
| **2. Revenue split, ledger & batch payout** | Fee split per request (10% added on top; provider share, fee, tx stored) | Provider Portal → Earnings; [reconciliation summary](week-4-test-report.md#reconciliation-host-2026-11-19-032647-utc) |
| | One transaction paying multiple providers | [e0131409…](https://stellar.expert/explorer/testnet/tx/e01314096a5edae4714bf6d9f9e26200d1e795e844178f2bb922f9415b6c0da4) (2 providers, public deployment); [6382069e…](https://stellar.expert/explorer/testnet/tx/6382069e37af125c89aaeb84b30260bef7c89c01dec8dbcbe6cef080a5fcd566) (4 providers, Week 2) |
| | Records matching on-chain data | Reconciliation: 10/10 settled requests and 4/4 batches MATCHED, 0 issues ([report](week-4-test-report.md#reconciliation-host-2026-11-19-032647-utc)); payment-records CSV export via `reconcile:run --csv` (held privately; available on request) |
| **3. Agent discovery, wallet bridge & web app** | Wallet bridge package (MCP server, 4 tools, spending limits, one-command setup) | [`packages/wallet-bridge`](../packages/wallet-bridge/README.md) — npm `steai-wallet-bridge` *(publication pending)* |
| | MCP and catalog links | [OpenAPI](https://api-steai.zenno.moe/v1/catalog/openapi.json) · [x402 Bazaar](https://api-steai.zenno.moe/discovery/resources) · [agent guide](https://steai.zenno.moe/docs/agents) |
| | Agent paying for a service; spending limit blocking a call | Claude Code model run [7918f0fa…](https://stellar.expert/explorer/testnet/tx/7918f0faeed8645c2b9fde40cba03ad6ad805d8d80154e4fa43f9fa928e99a17); three limit blocks ([report](week-4-test-report.md#sow-smoke-scenarios)) |
| | Live web app; provider managing services and payouts | <https://steai.zenno.moe> — Provider Portal (Freighter sign-in, domains, services, earnings with Stellar Expert links), Explorer, guides; [Week 3 browser evidence](week-3-browser-evidence.md) |
| | Claude Desktop and Provider Portal screenshots | [Walkthrough](screenshot-walkthrough.md): catalog search, one [Desktop payment](https://stellar.expert/explorer/testnet/tx/0fe0327f51cbdd6c0a60a296021d3c30a8e6a6de9b1183af074654d9ed5a59c7), a blocked call, wallet status and provider earnings |
| **4. Testnet deployment, smoke tests & handover** | Live URL | <https://steai.zenno.moe>, <https://api-steai.zenno.moe> |
| | Sample services in the 19 November smoke test | `demo-echo`, `llm-chat` (real LLM), `demo-provider-outage` |
| | Smoke test report | [week-4-test-report.md](week-4-test-report.md) |
| | Provider verification library | [`packages/provider-kit`](../packages/provider-kit/README.md) — npm `@zennomi/steai-provider-kit` *(publication pending)* |
| | Onboarding guides (testnet wallet, USDC, test funds) | [Provider guide](onboarding-provider.md) ([web](https://steai.zenno.moe/docs/providers)) · [Agent guide](onboarding-agent.md) ([web](https://steai.zenno.moe/docs/agents)) |
| | Documentation, architecture diagram, runbook | [Architecture](architecture.md) ([web](https://steai.zenno.moe/docs/architecture)) · [Runbook](runbook.md) · [Week 4 runbook](week-4-runbook.md) · weekly runbooks 1–3 |
| | Captioned screenshot walkthrough | [View the demo](screenshot-walkthrough.md) · [Repeat the capture](demo-script.md) |

## Pending items (owner: project team)

| Item | Status | Next step |
| --- | --- | --- |
| npm publication of both packages | Ready (`pnpm pack` verified) | [publishing.md](publishing.md), then re-run the smoke with `--use-npx` |
| Desktop provider-outage scenario | The 25 November Desktop attempt failed during lookup; the 19 November [smoke test](week-4-test-report.md#sow-smoke-scenarios) reached the failing provider | To capture that exact scenario in Desktop, use a published test outage service and compare balances before and after |
| Web-search sample service | Deferred | Provide the search backend; add a `/search` route to the sample provider and list it |
| Feedback form, Google Analytics | Hooks ready (`NEXT_PUBLIC_FEEDBACK_URL`, `NEXT_PUBLIC_GA_ID`) | Create the form/property, set the env, rebuild the web app |
| Repository visibility | — | Make `zennomi/steai` public for reviewers, or share access |
| Customer-development metrics (§7.3.2: 5+ beta testers, 30+ paid requests, 5+ feedback responses, mainnet waitlist) | Onboarding and test-funds tooling ready | Run the beta; export paid requests with `reconcile:run --csv` |

## 6.2 Reviewer quick check (no technical background needed)

1. Open <https://steai.zenno.moe/services> — current listings with their prices in USDC.
2. Open the [payout transaction](https://stellar.expert/explorer/testnet/tx/e01314096a5edae4714bf6d9f9e26200d1e795e844178f2bb922f9415b6c0da4) — one Stellar transaction paying two providers.
3. Open a [paid call](https://stellar.expert/explorer/testnet/tx/95498c64a243892a8213fb394b9ab55aae6044c2a89f0957052eae30ff123a53) — an agent paid 0.022 USDC for one LLM answer.
4. Read the [smoke test report](week-4-test-report.md) — each SOW scenario with its link.
