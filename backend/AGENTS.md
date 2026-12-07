# STEAI gateway API — agent notes

NestJS 10 + TypeScript on Node 24, PostgreSQL via TypeORM, Redis (cache, throttling, BullMQ), `@stellar/stellar-sdk` and `@x402/*` for paid requests on Stellar Testnet. Read the root `AGENTS.md` first; this file only covers `backend/`.

## Commands (from the repo root)

```bash
pnpm --filter @steai/backend dev                 # API on APP_PORT (3004 locally)
pnpm --filter @steai/backend start:bg:dev        # background worker
pnpm --filter @steai/backend typecheck
pnpm --filter @steai/backend lint:ci
pnpm --filter @steai/backend test -- src/api/gateway/gateway.service.spec.ts
pnpm --filter @steai/backend build
```

`@zennomi/steai-provider-kit` is consumed from its `dist/`; build it first after changing `packages/provider-kit/src`.

## Layout

```text
src/main.ts, api-root.module.ts       HTTP entry
src/background.ts, worker-root.module.ts, background/   worker entry: payment recovery, reconciliation, payout jobs
src/api/<feature>/                    controller + service + dto/ + entities/ per feature
                                      (auth, account, catalog, gateway, health, network, payout, provider)
src/common/                           decorators, guards, filters, exceptions, DTOs, shared types
src/infra/database/                   TypeORM config, data source, AbstractEntity, migrations, seeds
src/infra/redis/, infra/stellar/, infra/x402/   infrastructure clients and their typed config
src/config/, constants/, utils/       app config, enums, pure helpers
src/scripts/                          CLI scripts (payout, reconcile, testnet, sample provider)
```

Path aliases (`@/api/*`, `@/common/*`, `@/infra/*`, `@/config/*`, `@/constants/*`, `@/utils/*`, `@/background/*`) are declared in both `tsconfig.json` and `jest.config.ts`; keep them in sync.

## Rules that are easy to miss

- **Migrations:** generate them, never write them by hand: `pnpm --filter @steai/backend migration:generate src/infra/database/migrations/<name>`; apply with `migration:up`. Never rename or edit an applied migration — class names are stored in the `migrations` table.
- **Public contract:** routes, Swagger tags and response shapes are consumed by the web app, the wallet bridge and the public OpenAPI catalog. Internal renames must not change them.
- **Entities** extend `AbstractEntity`. Status/type columns are `int` columns backed by numeric enums — do not switch to string enums.
- **Money:** USDC amounts are 7-decimal Stellar strings/bigints; use `src/utils/stellar-amount.ts`, never floats.
- **Lists:** `GET` list endpoints use offset pagination — request DTO extends `PageOptionsDto`, service calls `paginate(...)` and returns `OffsetPaginatedDto<T>`.
- **DTOs:** use the field decorators in `@/common/decorators/field.decorators` and the transform decorators (`@ToBoolean()`, `@ToNumber()`, `@ToArray()`, …) for query params. Validate every input in DTOs; authN/authZ belongs to guards, not controllers.
- **Config:** typed `registerAs` configs validated at startup; read them through `ConfigService<AllConfigType>`. Never log secrets, signing keys or payment payloads.
- Controllers stay thin; logic lives in services. Prefer `type` for unions, `interface` for `extends`/`implements`; `import type` for type-only imports; aliases instead of deep `../` paths. Prettier (single quotes, trailing commas) and organize-imports run through ESLint.

## Scripts in `src/scripts/`

- Run through the package scripts (`payout:run`, `reconcile:run`, `testnet:*`, `x402:pay`, `provider:sample`) or `pnpm env-cmd ts-node src/scripts/<path>`.
- Parse CLI args before creating the Nest app. One required argument is positional; anything else uses space-separated kebab-case flags (`--created-since <iso-date>`, not `--flag=value`).
- Create the app with `NestFactory.create(SomeModule, { logger: getScriptLogLevel() })` (`src/scripts/script-utils.ts`, driven by `APP_LOG_LEVEL`). Do not call `app.init()` or `process.exit()`; set `process.exitCode` on failure and `await app.close()` in `finally`.

## Ledger safety

Payouts and settlement recovery run against a durable spend ledger. Never delete or reset ledger rows to unblock a test; recover from the original reservation. Testnet only.
