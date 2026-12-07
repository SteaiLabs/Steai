# Week 4 smoke test report — public Stellar Testnet deployment

**Result: PASSED** on 2026-11-19, 03:19:09–03:21:53 UTC, against the public deployment <https://api-steai.zenno.moe> / <https://steai.zenno.moe>. Run `2cc5f431-4101-46ef-9dbc-a39db2527290`, driver `packages/wallet-bridge/scripts/week4-smoke.mjs` (local build of the wallet bridge), Node 24.22.1. Reproduce with [week-4-runbook.md](week-4-runbook.md).

Only public evidence is used: the hosted REST/x402 API, Stellar Testnet RPC/Horizon and the two private test wallets. No database access, mocks or fake payment network. Reconciliation was run separately on the host.

## Wallets

| Role | Address | USDC before → after | Debit |
| --- | --- | --- | ---: |
| Agent via MCP bridge (Claude/Cursor path) | [`GDVZJOAW…SIE2`](https://stellar.expert/explorer/testnet/account/GDVZJOAWWC3JSW4RHEBSBABNTPDIEOGA4O6MO6MMD3GCITISQWKDSIE2) | 0.4010000 → 0.3570000 | 0.0440000 |
| Custom agent (plain x402 HTTP) | [`GBWN5NVF…TXOX`](https://stellar.expert/explorer/testnet/account/GBWN5NVFUOQHKLHYDL2B4IAKTZGCXLH5FG2PFKZSTSOYS62SHM6ATXOX) | 0.5000000 → 0.4780000 | 0.0220000 |
| Provider A (echo, outage) | [`GBIF3EX2…NLJS`](https://stellar.expert/explorer/testnet/account/GBIF3EX2UWMMMCD2IFNCV2EH6RDSKMKJKHNWOUYUVAE36M5GV4RJNLJS) | +0.0200000 in the observed batch | |
| Provider B (LLM) | [`GDALRKXQ…DBOA`](https://stellar.expert/explorer/testnet/account/GDALRKXQGRC2XFEEWEUE3A4S7FTNF7UAXGJ6GUGZSBPRTBTVHLN2DBOA) | +0.0600000 in the observed batch | |
| Gateway treasury | [`GAM6UMID…PBFQ`](https://stellar.expert/explorer/testnet/account/GAM6UMIDEHSUTJCBWOK5M6YDDTFTPA5IALVIOQDPON7CNPEHDLFXPBFQ) | receives payments, pays batches | |

Debits equal exactly the fee-inclusive prices of the successful calls (bridge: echo 0.011 + LLM 0.022 + Claude echo 0.011; agent: LLM 0.022). Authorizations signed: 0.110 USDC, below the 1 USDC run cap.

## SOW smoke scenarios

| # | Scenario (SOW Deliverable 4) | Result | Evidence |
| --- | --- | --- | --- |
| 1 | **Successful paid call** — MCP `demo-echo` | ✅ success, 0.011 USDC | [tx 8f561ebc…](https://stellar.expert/explorer/testnet/tx/8f561ebcdc25e0f5ed6edbc3e8c66478b3ab2773d8aa560aebd7bfea60b58b69), request `da971c4a-ffb2-487b-b1fc-59ee74afafb2` |
| 1b | Successful paid call — MCP `llm-chat` (real LLM answer) | ✅ success, 0.022 USDC | [tx 95498c64…](https://stellar.expert/explorer/testnet/tx/95498c64a243892a8213fb394b9ab55aae6044c2a89f0957052eae30ff123a53), request `3eb70ee6-cd66-4549-8a97-893d608632ef` |
| 1c | Successful paid call — custom agent script, `llm-chat` | ✅ HTTP 200 + `PAYMENT-RESPONSE` | [tx 4aa3fb2c…](https://stellar.expert/explorer/testnet/tx/4aa3fb2c70ff64261836204b7d2413635f9d344cbf320f9c3b2c435b706a26e5), request `bf426e48-5105-4e13-93fe-aaa0b8ca85a9` |
| 1d | Successful paid call — **Claude Code model** (search → details → pay → wallet status) | ✅ one paid call, charged | [tx 7918f0fa…](https://stellar.expert/explorer/testnet/tx/7918f0faeed8645c2b9fde40cba03ad6ad805d8d80154e4fa43f9fa928e99a17), request `068908ee-f7b2-4b6a-b044-0a0db055cce6`; model cost $0.028 |
| 2 | **Failed provider call not charged** — MCP `demo-provider-outage` | ✅ `not_charged`, balance unchanged | request `4ea6df77-84b4-48e5-b6eb-3027c544345b` (`PROVIDER_FAILED`, provider 503) |
| 2b | Failed provider call not charged — custom agent | ✅ HTTP 424, status `charged:false`, balance unchanged | request `25531817-7a85-4f33-9173-1b56298294fb` |
| 3 | **Duplicate request not charged twice** — MCP recovery with the same reservation | ✅ same request/result, no new authorization, 0 extra debit | request `da971c4a-…` |
| 3b | Duplicate request — same `Idempotency-Key` + result token over HTTP | ✅ `X-Steai-Idempotent-Replay: true`, same request ID and body, 0 extra debit after 20 s | request `bf426e48-…` |
| 4 | **Over-budget call blocked** — max per call / daily budget / category | ✅ all three rejected (`max_per_call`, `daily_budget`, `category_not_allowed`), no signing intent, 0 debit | bridge ledger unchanged |
| 5 | **Batch payout received** | ✅ one transaction paid both providers | [payout tx e0131409…](https://stellar.expert/explorer/testnet/tx/e01314096a5edae4714bf6d9f9e26200d1e795e844178f2bb922f9415b6c0da4) (memo `steai-payout:980be1f1`): 0.06 USDC → provider B, 0.02 USDC → provider A |
| 6 | **Records reconciled** | ✅ coverage complete, 0 mismatch | reconciliation run `486209b1-6ec4-4696-aae7-ca7a3bc6558b` (below) |
| — | Discovery agreement | ✅ REST, OpenAPI, Bazaar and 402 agree for all three services | 3 services, categories demo(2)/llm(1) |

The Claude echo payment was paid out in the next scheduled batch, [deabe90c…](https://stellar.expert/explorer/testnet/tx/deabe90cabcaa3d7c373e6464e8e26f97ffaa43b7f5c236c9d4e71d78fcb48a0).

## Reconciliation (host, 2026-11-19 03:26:47 UTC)

| Amount | USDC |
| --- | ---: |
| Confirmed received | 0.1650000 |
| Platform fees | 0.0150000 |
| Confirmed paid out | 0.1500000 |
| Unpaid provider liabilities | 0.0000000 |
| Uncertain settlement amount | 0.0000000 |

Counts: 17 requests, 10 settled / **10 matched**, 0 mismatch, 0 not found, 0 pending, 4 confirmed payout batches / **4 matched**, 0 issues. Every settled request has a payout transaction; the 7 failed requests have no transaction. "Confirmed received" (0.165) equals the total debited from the two test wallets across all Week 4 runs. The CSV export is kept privately by the operator.

## Findings fixed during the run

1. **Cloudflare replaced gateway 502/504 responses.** The first full run (02:59 UTC) found that the CDN in front of the API swapped the gateway's JSON 502 for its own HTML page and dropped `X-Steai-Request-Id`. The bridge therefore kept the outage call as `pending/unknown` (safe, but stuck), although the gateway had recorded `PROVIDER_FAILED`. Fix (commit `9832782`): provider failures and timeouts now return **424 Failed Dependency** with the same JSON body. After redeploying, the stuck reservation was recovered **with the same reservation ID** as `not_charged` (request `87de069a-…`), with no new authorization and no debit.
2. Two smoke-driver bugs (zero-balance parsing; x402 client scope) were fixed in `week4-smoke.mjs`. Payments made before those failures are legitimate and are included in the reconciliation above.

## Quality gates (commit `ef9c9f9`)

| Package | typecheck | lint | tests | build |
| --- | --- | --- | --- | --- |
| backend | ✅ | ✅ | ✅ 53 suites / 728 tests | ✅ |
| frontend | ✅ | ✅ (ESLint + Prettier) | — (no test runner) | ✅ |
| provider-kit | ✅ | ✅ | ✅ 9 tests | ✅ |
| wallet-bridge | ✅ | ✅ | ✅ 140 tests | ✅ |

CI: [run 44451526423](https://github.com/zennomi/steai/actions/runs/44451526423) green. Both npm tarballs (`pnpm pack`) contain only `dist`, `README.md` and `package.json`; installing them in a clean directory gives a working `steai-wallet-bridge --version` and ESM/CJS imports of the provider kit.

## Earlier weeks (local Testnet evidence)

| Week | Evidence |
| --- | --- |
| 1 | First x402 settlement [330de16c…](https://stellar.expert/explorer/testnet/tx/330de16ccb64fc5ddf9124023b74b7b90bf17814b6e08266d251e3eaedb934b4); provider failure not charged; signature tampering rejected — [week-1-runbook](week-1-runbook.md#evidence-record) |
| 2 | Replay/duplicate/409/429/timeout/recovery cases; batch payout to four wallets [6382069e…](https://stellar.expert/explorer/testnet/tx/6382069e37af125c89aaeb84b30260bef7c89c01dec8dbcbe6cef080a5fcd566) — [week-2-runbook](week-2-runbook.md#live-evidence--2026-11-03) |
| 3 | Real stdio MCP payment [f311419b…](https://stellar.expert/explorer/testnet/tx/f311419b2d3cd56c4ed2ffd706147d899cf9eff15c89f7ffffe1a7876dbdede3), spending blocks, Claude Code model run [90fa9b82…](https://stellar.expert/explorer/testnet/tx/90fa9b823528aafef17d1579a857077a97cab6da4b7adffc1018f68a1c030df8), portal onboarding — [week-3 evidence](week-3-live-evidence.md), [model](week-3-model-evidence.md), [browser](week-3-browser-evidence.md) |

Note: Weeks 1–2 recorded provider failures as HTTP 502/504; since Week 4 the gateway answers 424 for the same outcome.

## Not covered by this automated run

- Claude Desktop and Cursor **UI** (the same bridge and MCP tools were exercised by an SDK client and by the Claude Code model): manual checklist in [demo-script.md](demo-script.md#claude-desktop--cursor-checklist).
- `npx` installation of the published packages (publication pending, see [publishing.md](../publishing.md)); the smoke supports `--use-npx` for the re-check.
- Freighter's interactive sign-in dialog (user action; the Earnings page was verified in a signed-in browser session).
