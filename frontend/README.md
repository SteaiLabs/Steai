# STEAI Provider Portal

Next.js frontend for the Stellar AI Service Gateway: the public Service Explorer and guides, and the Provider Portal (wallet sign-in, domain verification, services, earnings and payouts). Agents pay through the gateway API or the wallet bridge, not the browser.

## Local development

Requires Node 24 and pnpm 12.16.1. Run from the repository root:

```bash
pnpm install
pnpm --filter @steai/frontend dev
```

Set `frontend/.env.local` (never commit it):

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_STELLAR_NETWORK=TESTNET
```

The API must be running for sign-in and the portal. See the [operations runbook](../docs/runbook.md) for Postgres/Redis, Freighter, test funds, and the signed sample provider.

## Routes

Paths are defined once in `src/config/routes.ts`.

Public:

- `/`: STEAI overview and portal entry.
- `/services`, `/services/[slug]`: Service Explorer and service detail with agent setup.
- `/docs/agents`, `/docs/providers`, `/docs/architecture`: guides.
- `/sign-in`: Stellar wallet sign-in.

Provider Portal (signed in):

- `/dashboard/services`: domains, onboarding readiness, service list and publishing.
- `/dashboard/services/new`: create a draft with JSON request/response formats.
- `/dashboard/services/[id]`: edit an owned service; saving an Active service returns it to Draft.
- `/dashboard/earnings`: revenue summary, paid requests and payout batches with Stellar Expert links.
- `/dashboard/wallet`: testnet account status, Friendbot and USDC trustline.
- `/dashboard/me`: current user profile.

## Code layout

`src/app` holds routes, layouts and the client provider tree (`app/_providers`). Each product area lives in `src/features/<name>` with `api/`, `hooks/`, `components/`, `schemas/` and an `index.ts` public surface. Shared pieces are in `src/components` (`ui` is shadcn), `src/lib` and `src/config`. File names are kebab-case. Conventions for contributors and agents are in [AGENTS.md](AGENTS.md).

## Checks

```bash
pnpm --filter @steai/frontend typecheck
pnpm --filter @steai/frontend lint:ci
pnpm --filter @steai/frontend build
pnpm --filter @steai/frontend knip
```

There is no frontend test runner configured. Use the runbook and browser smoke checklist for end-to-end checks.
