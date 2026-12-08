# Steai — Stellar AI Service Gateway

*One Stellar wallet. Every AI service your agent needs.*

Steai is a payment and discovery layer for AI agents on Stellar. Agents find third-party AI services and pay **per successful request in USDC** using the [x402](https://github.com/x402-foundation/x402) standard; providers list their API once and receive batch USDC payouts without building accounts or billing. This repository contains the **Stellar Testnet MVP**.

| | |
| --- | --- |
| Web app (Explorer, guides, Provider Portal) | <https://steai.zenno.moe> |
| Gateway API | <https://api-steai.zenno.moe> · [OpenAPI catalog](https://api-steai.zenno.moe/v1/catalog/openapi.json) · [x402 Bazaar](https://api-steai.zenno.moe/discovery/resources) |
| Proof of work (Stellar Testnet) | [Provider Portal, Claude Desktop and Stellar Expert screenshots](docs/sow-1/proof-of-work.html) |
| Archived SOW 1 evidence | [docs/sow-1/](docs/sow-1/README.md) · [evidence](docs/sow-1/evidence.md) · [smoke test report](docs/sow-1/week-4-test-report.md) |

## How it works

Provider lists a service (description, formats, USDC price, payout wallet) → agent discovers it (MCP or public catalog) → agent calls and pays with x402 (USDC only, fees sponsored) → gateway forwards a signed request and **charges only on success** → revenue split (provider share + 10% platform fee) → batch USDC payout to providers. Details: [architecture](docs/architecture.md).

## Quick start

**Agent developers** (Claude Desktop / Cursor, Node.js 24+):

```sh
npx -y steai-wallet-bridge@0.1.0 init \
  --gateway https://api-steai.zenno.moe --client claude --max-per-call 0.05 --daily-budget 0.50
```

Fund the printed address with Testnet USDC at <https://faucet.circle.com/>, restart the client and ask it to search STEAI services. Guide: [docs/onboarding-agent.md](docs/onboarding-agent.md).

**Providers:** sign in at <https://steai.zenno.moe/dashboard/services> with Freighter, verify your domain, protect your endpoint with [`@zennomi/steai-provider-kit`](packages/provider-kit/README.md) and publish. Guide: [docs/onboarding-provider.md](docs/onboarding-provider.md).

Sample services on the public gateway: `reviewer-llm-chat` (real LLM, 0.022 USDC) and `image-generation` (real PNG, 0.055 USDC).

## Repository layout

```text
backend/                 NestJS gateway API, background worker (recovery, reconciliation, payouts), scripts
frontend/                Next.js web app: Service Explorer, guides, Provider Portal
packages/provider-kit/   @zennomi/steai-provider-kit — verify gateway request signatures
packages/wallet-bridge/  steai-wallet-bridge — local MCP server, Testnet wallet, spending limits
docs/                    architecture, onboarding guides, operations runbook, publishing
docs/sow-1/              SOW 1 archive: SOW, evidence, weekly runbooks, smoke report, walkthrough
```

## Local development

Requirements: Node.js 24, pnpm 12.16.1, Docker.

```sh
pnpm install
docker compose -f backend/docker-compose.yml up -d    # Postgres + Redis
cp backend/.env.example backend/.env                    # fill in Testnet keys
pnpm --filter @zennomi/steai-provider-kit build
pnpm --filter @steai/backend migration:up
pnpm dev                                                # API :3004, web :3005
pnpm --filter @steai/backend start:bg:dev               # worker
```

Checks (also run in CI): `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. Full instructions: [docs/runbook.md](docs/runbook.md).

## Documentation

| Topic | Document |
| --- | --- |
| Architecture and diagrams | [docs/architecture.md](docs/architecture.md) |
| Provider onboarding | [docs/onboarding-provider.md](docs/onboarding-provider.md) |
| Agent developer onboarding | [docs/onboarding-agent.md](docs/onboarding-agent.md) |
| Operations runbook (config, deploy, payouts, incidents) | [docs/runbook.md](docs/runbook.md) |
| Smoke tests | [docs/runbook.md §10](docs/runbook.md#10-smoke-tests) |
| Publishing the npm packages | [docs/publishing.md](docs/publishing.md) |
| SOW 1 archive (evidence, weekly runbooks, smoke report, screenshot walkthrough, proof of work) | [docs/sow-1/](docs/sow-1/README.md) |

## Scope

Stellar Testnet only. Out of scope for this MVP: mainnet and real funds, custody/legal review, KYC/AML, third-party audit, MPP, usage-based pricing and streaming, on-chain registry or split contracts, passkey smart accounts, automated refunds and disputes.

## Contributing

Conventional Commits with a required scope: `backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps`, `docs`. See [AGENTS.md](AGENTS.md) for workspace rules.
