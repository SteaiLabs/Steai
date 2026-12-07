# STEAI backend

The gateway between AI agents and paid AI services on Stellar Testnet. One NestJS codebase builds two processes:

| Process | Entry | What it does |
| --- | --- | --- |
| API | `src/main.ts` | SEP-10 wallet sign-in, provider portal (domains, services, earnings), public service catalog and OpenAPI, x402 paid gateway that forwards signed requests to providers and charges only on success |
| Worker | `src/background.ts` | BullMQ jobs: settlement recovery, ledger reconciliation and batched USDC payouts to providers |

Operations (deploy, funding, payouts, recovery, smoke tests) live in the [runbook](../docs/runbook.md); the design is in [architecture](../docs/architecture.md). This file covers working on the code.

## Source map

```text
src/
  api/
    auth/        SEP-10 challenge + login, JWT access/refresh sessions
    account/     current user (/v1/users) and the user/session entities
    network/     Stellar account readiness, USDC trustline XDR, Friendbot (/v1/stellar)
    provider/    provider domains (/.well-known verification file) and services
    catalog/     public catalog, categories, formats, OpenAPI and x402 discovery
    gateway/     x402 paid endpoint, request state machine, provider forwarder  → gateway/README.md
    payout/      revenue ledger, earnings API, reconciliation, payouts          → payout/README.md
    health/
  background/    worker module and job processors                               → background/README.md
  common/        decorators, guards, filters, exceptions, DTOs, shared types
  infra/
    database/    TypeORM config, CLI data source, AbstractEntity, migrations, seeds
    redis/       Redis config (cache, throttler, BullMQ)
    stellar/     RPC client, USDC asset helpers, SAC transfer ledger parsing
    x402/        facilitator client, payment requirements, Bazaar metadata
  config/  constants/  utils/
  scripts/       payout, reconcile, testnet setup and smoke, sample provider     → scripts/testnet/README.md
```

Imports use the aliases `@/api`, `@/background`, `@/common`, `@/config`, `@/constants`, `@/infra` and `@/utils` (configured in `tsconfig.json` and `jest.config.ts`).

## Running locally

Requirements: Node.js 24, pnpm 12.16.1, Docker. Run commands from the repository root.

```bash
pnpm install
cp backend/.env.example backend/.env          # then fill in Testnet keys
docker compose -f backend/docker-compose.yml up -d
pnpm --filter @zennomi/steai-provider-kit build
pnpm --filter @steai/backend migration:up
pnpm --filter @steai/backend dev              # API, Swagger UI at /docs in development
pnpm --filter @steai/backend start:bg:dev     # worker
```

`.env.example` documents every variable by group (app, database, Redis, auth, Stellar, x402, payouts, rate limits). Config is validated at startup, so a missing or malformed value stops the process with the variable name. `pnpm --filter @steai/backend testnet:setup-accounts` creates Testnet treasury, payer and provider keys into a private env file outside the checkout.

## Database

- Generate a migration from entity changes — never write one by hand:
  `pnpm --filter @steai/backend migration:generate src/infra/database/migrations/<name>`
- Apply / revert / inspect: `migration:up`, `migration:down`, `migration:show`.
- Applied migrations are recorded by class name; do not rename or edit them.
- `seed:run` creates the operator account for `SEED_ADMIN_WALLET_ADDRESS` if that wallet does not exist yet (`src/infra/database/seeds/admin-user.seeder.ts`). It never changes an existing user's role.

## Scripts

| Script | Purpose |
| --- | --- |
| `payout:run`, `reconcile:run` | one-off payout batch or reconciliation run (same code as the worker jobs) |
| `testnet:setup-accounts`, `testnet:fund-usdc` | create and fund Testnet accounts |
| `testnet:list-sample-services`, `testnet:week2-smoke` | inspect sample services, run the end-to-end paid-request smoke |
| `provider:sample` | local signed sample provider (chat and image endpoints) |
| `x402:pay` | pay for one gateway call from the command line |
| `jwt:generate` | mint an access token for a user id (local debugging) |

Scripts read `backend/.env` through `env-cmd`; most use `--no-override` so exported shell variables win.

## Tests and checks

```bash
pnpm --filter @steai/backend test                                   # Jest, no DB or network needed
pnpm --filter @steai/backend test -- src/api/gateway/gateway.service.spec.ts
pnpm --filter @steai/backend typecheck
pnpm --filter @steai/backend lint:ci
pnpm --filter @steai/backend build
```

CI runs the same four checks. Test env defaults are in `test/setup-env.mjs`.
