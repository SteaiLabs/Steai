# STEAI repository guidance

## Layout

- `backend/`: NestJS gateway API and background worker (`@steai/backend`)
- `frontend/`: Next.js web app (Provider Portal, Service Explorer) (`@steai/frontend`)
- `packages/provider-kit/` (`@zennomi/steai-provider-kit`): gateway request signing/verification helpers, consumed by the backend through `dist/`; published to npm manually (see `docs/publishing.md`)
- `packages/wallet-bridge/` (`steai-wallet-bridge`): local stdio MCP server, testnet wallet, durable spending policy and x402 client; published to npm manually (see `docs/publishing.md`)
- `packages/*`: add reusable TypeScript packages only after a real shared contract binding or schema exists
- `contracts/`: Soroban/Rust workspace when contracts are introduced; it is not a pnpm package

This repository uses pnpm 12.16.1, Node.js 24, and one root `pnpm-lock.yaml`. Do not add Turbo or Nx.

`backend/` and `frontend/` have their own agent guidance. Read the nearest `AGENTS.md` when working in a package, and edit the package `AGENTS.md` directly when a convention changes. There are no per-tool rule directories (`.cursor/`, `.claude/`, …) inside the packages; do not add them.

## Local development

```bash
pnpm install
docker compose -f backend/docker-compose.yml up -d   # Postgres + Redis
pnpm dev                                             # backend :3004, frontend :3005
```

The backend reads env from a local file based on `backend/.env.example`. The frontend validates `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_API_URL` in `frontend/src/env.ts`, so set them for `build` (CI uses `http://localhost:3001` and `http://localhost:3000`). For local development, configuration, deployment, the sample provider and services, payouts, recovery and smoke tests, follow `docs/runbook.md`. Onboarding: `docs/onboarding-provider.md` and `docs/onboarding-agent.md`; the wallet bridge: `packages/wallet-bridge/README.md`; architecture: `docs/architecture.md`. The SOW 1 record (weekly runbooks, evidence, smoke reports, proof of work) is archived in `docs/sow-1/` and is not updated; put new SOW documents in their own `docs/sow-<n>/` folder.

## Dependencies

Run package commands from the root and target a package explicitly:

```bash
pnpm --filter @steai/backend add <package>
pnpm --filter @steai/frontend add <package>
```

Use a `catalog:` entry in `pnpm-workspace.yaml` for versions shared by multiple workspace projects. Keep package-specific dependencies in the package that owns them. Never create `packages/shared` just for speculative utilities; wait for contract bindings or API schemas that both apps consume.

## Verification

CI (`.github/workflows/checks.yml`) runs `typecheck`, `lint:ci`, `test`, and `build` per package for `backend`, `frontend`, `provider-kit`, and `wallet-bridge`. Before reporting a package change, run the same checks for the packages you touched:

```bash
pnpm --filter @steai/<package> typecheck
pnpm --filter @steai/<package> lint:ci
pnpm --filter @steai/<package> test
pnpm --filter @steai/<package> build
```

- The backend imports `@zennomi/steai-provider-kit` from its built `dist/`. After changing `packages/provider-kit/src`, run `pnpm --filter @zennomi/steai-provider-kit build` before checking the backend.
- Run a single backend Jest file with `pnpm --filter @steai/backend test -- src/api/gateway/gateway.service.spec.ts`.
- The frontend has no test script; its `lint:ci` also runs `prettier --check` with `--max-warnings=0`.

Root commands run the workspace checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

## Commits

Use Conventional Commits with one of these required scopes:

`backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps`, `docs`

Examples: `feat(backend): add health endpoint`, `chore(repo): consolidate workspace tooling`.

## Root-owned files

The root orchestrator owns workspace configuration, the root lockfile, CI, root scripts, and shared catalogs. Package workers must not edit these files or run a root-wide dependency operation unless the task explicitly asks for it. Package workers may use `pnpm --filter <package> add` for package-local dependencies and must report any cross-package need.

Do not commit environment files, generated build output, `node_modules`, local `.unipi` state, or bridge wallet/config/ledger/replay material. Bridge homes belong outside the repository (0700 directory, 0600 files). Never delete or reset an unresolved spend ledger to make budget available; recover using the original reservation and result capability.
