# STEAI web app — agent notes

Next.js 16 (App Router, React 19, React Compiler), Tailwind 4 + shadcn/ui, TanStack Query, Zustand, Zod, react-hook-form, Stellar Wallets Kit / Freighter. Testnet only. Read the root `AGENTS.md` first; this file only covers `frontend/`.

## Commands (from the repo root)

```bash
pnpm --filter @steai/frontend dev        # http://localhost:3005
pnpm --filter @steai/frontend typecheck
pnpm --filter @steai/frontend lint:ci    # eslint --max-warnings=0 + prettier --check
pnpm --filter @steai/frontend build      # needs NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_API_URL
pnpm --filter @steai/frontend knip       # unused files/exports/deps
```

There is no test script. `lint:ci` must be clean before you report a change; run `pnpm --filter @steai/frontend format` to fix formatting.

## Layout

```text
src/app/              routes and layouts only; app/_providers holds the client provider tree
src/features/<name>/  api/ hooks/ components/ schemas/ helpers/ + index.ts (public surface)
src/components/ui     shadcn primitives (vendor code — regenerate rather than hand-edit)
src/components/shared app-wide presentational pieces (brand, page header, info tip, …)
src/components/layout header, footer
src/lib/              axios client, AppError, auth store/session, wallet, formatters, shared Zod schemas
src/config/           routes, site and SEO config
src/env.ts            validated public env (NEXT_PUBLIC_*)
```

Features: `auth`, `dashboard`, `earnings`, `explorer`, `guides`, `home`, `provider`, `wallet`. Import another feature only through its `index.ts`.

## Conventions

- **Files:** kebab-case everywhere, including components (`service-card.tsx` exporting `ServiceCard`). Suffixes: `*.api.ts`, `*.schema.ts`, `*.types.ts`, hooks `use-*.ts`.
- **Exports:** named exports only, except where Next.js requires a default (`page`, `layout`, `route`, metadata files). No barrel inside a component folder; feature-level `index.ts` is the only barrel.
- **Imports:** use the `@/` aliases, never `../`. Prettier sorts imports; do not hand-order them.
- **Routes:** every path lives in `src/config/routes.ts`. Never hardcode an `href`. A new dashboard page is not done until it is in the sidebar (`features/dashboard/components/dashboard-sidebar`) or you state why it is not.
- **Server vs client:** `page.tsx`/`layout.tsx` stay Server Components with thin logic; put `"use client"` on the smallest interactive leaf inside a feature. Use the Metadata API, not manual `<meta>`.

## Data and state

- HTTP goes through the single axios instance in `src/lib/api.ts`; never call `fetch`/`axios` from components.
- Group endpoint functions by backend resource in `features/<name>/api/<resource>.api.ts` (e.g. `wallet/api/stellar.api.ts` for `/v1/stellar`, `provider/api/provider-services.api.ts`); one exported function per endpoint, Zod-parsed, with an explicit return type. Hooks follow the same grouping (`hooks/use-<resource>.ts`). Normalise failures with `toAppError` (`src/lib/app-error.ts`) — never swallow errors or show raw stack traces.
- Query keys come from each feature's `api/query-keys.ts` factory (`as const`, hierarchical). Wrap every `useQuery`/`useMutation` in a hook under `features/<name>/hooks`; pass the `AbortSignal` through; invalidate the affected keys on mutation success.
- Zustand holds client state only (auth session in `src/lib/auth-store.ts`). Read it through selectors, keep side effects and server data out of stores, and never touch `window`/`localStorage` at module init.
- Forms: react-hook-form + `zodResolver`, schemas in `features/<name>/schemas`, full `defaultValues`, `useWatch` instead of root `watch()`, disable submit while `isSubmitting`, map API errors with `setError`.

## TypeScript and UI

- Strict mode. Derive types from Zod (`z.infer`). No `any`, `as` casts, `!`, native `enum`, or `I`/`T` prefixes. Give exported functions explicit return types.
- Tailwind + `cn()` with theme tokens — no hex colours, inline styles, CSS modules. Mobile-first. Skeletons sized like the real content. Semantic HTML and labelled controls.
- Amounts are USDC strings from the API; format them with the helpers in `src/lib`, never with floating-point math.

## Guardrails

- Ask before adding dependencies, changing routing or rendering strategy, or reshaping global state.
- Never log env values, wallet secrets or signed payloads.
- Stellar: Testnet only. Use `@stellar/stellar-sdk` and the wallet helpers in `src/lib/stellar-wallet.ts`; the browser signs auth challenges and trustlines, it never pays for agent calls.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
