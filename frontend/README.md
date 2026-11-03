# STEAI Provider Portal

Next.js frontend for the Stellar AI Service Gateway. Week 1 covers wallet sign-in, domain verification, service creation/editing, and publishing. Paid calls run through the backend testnet script, not the browser.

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

The API must be running for sign-in and the portal. See [Week 1 runbook](../docs/week-1-runbook.md) for Postgres/Redis, Freighter, test funds, and the signed mock provider.

## Routes

- `/`: STEAI overview and portal entry.
- `/sign-in`: Stellar wallet sign-in.
- `/dashboard/services`: domains, onboarding readiness, service list and publishing.
- `/dashboard/services/new`: create a draft with JSON request/response formats.
- `/dashboard/services/[id]`: edit an owned service; saving an Active service returns it to Draft.
- `/dashboard/wallet`: testnet account status, Friendbot and USDC trustline.
- `/dashboard/me`: current user profile.

## Checks

```bash
pnpm --filter @steai/frontend typecheck
pnpm --filter @steai/frontend lint:ci
pnpm --filter @steai/frontend build
pnpm --filter @steai/frontend exec knip
```

There is no frontend test runner configured. Use the runbook and browser smoke checklist for end-to-end checks.
