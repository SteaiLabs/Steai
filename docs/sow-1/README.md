# SOW 1 archive — Stellar Testnet MVP (Instaward, 30 days)

**Status: Completed.** Delivery period 31 October – 25 November 2026, Stellar **Testnet** only. Statement of work: [sow.md](sow.md).

These files are the historical record of SOW 1. They are kept as delivered and are **not updated**: commands, hosts and sample services may have changed since. For current operations use the [operations runbook](../runbook.md), [architecture](../architecture.md) and the onboarding guides ([provider](../onboarding-provider.md), [agent](../onboarding-agent.md)).

## Scope

| Deliverable | Summary |
| --- | --- |
| 1. Gateway core & x402 payments | NestJS backend, provider onboarding and verification, one paid endpoint with charge-on-success, OZ Channels facilitator |
| 2. Revenue split, ledger & batch payout | 10% platform fee on top, payment records, batch USDC payouts, reconciliation |
| 3. Agent discovery, wallet bridge & web app | `steai-wallet-bridge` MCP server with spending limits, OpenAPI / x402 Bazaar catalog, Provider Portal, Service Explorer |
| 4. Testnet deployment, smoke tests & handover | Public deployment, sample services, smoke tests, guides, architecture, runbook, screenshot walkthrough |

## Start here (reviewers)

1. [Evidence of completion](evidence.md) — each deliverable mapped to its proof (SOW §6).
2. [Week 4 smoke test report](week-4-test-report.md) — every SOW scenario with Stellar Expert links.
3. [Screenshot walkthrough](screenshot-walkthrough.md) — the demo without technical setup.
4. Proof of work: [HTML](proof-of-work.html) · [DOCX template](steai-Proof-of-work-Template.docx).

## Files

| Group | Files |
| --- | --- |
| SOW and proof of work | [sow.md](sow.md), [proof-of-work.html](proof-of-work.html), [steai-Proof-of-work-Template.docx](steai-Proof-of-work-Template.docx) |
| Evidence | [evidence.md](evidence.md), [week-4-test-report.md](week-4-test-report.md), [week-3-live-evidence.md](week-3-live-evidence.md), [week-3-model-evidence.md](week-3-model-evidence.md), [week-3-browser-evidence.md](week-3-browser-evidence.md) |
| Weekly runbooks | [Week 1](week-1-runbook.md) (onboarding, x402) · [Week 2](week-2-runbook.md) (safe retries, ledger, payouts) · [Week 3](week-3-runbook.md) (discovery, wallet bridge) · [Week 4](week-4-runbook.md) (deployment, sample services, smoke tests) |
| Demo | [screenshot-walkthrough.md](screenshot-walkthrough.md), [demo-script.md](demo-script.md) (shot list and Claude Desktop / Cursor checklist) |
| Spike | [spikes/x402-mcp-stellar.md](spikes/x402-mcp-stellar.md) (Week 1 x402 MCP de-risking) |
