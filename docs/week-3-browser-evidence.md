# Week 3 browser verification — 2026-11-06

Real Chrome through the browser harness, owned tab only. Local STEAI API `http://localhost:3100` and web app `http://localhost:3101`; signed sample provider `localhost:4117`. Existing user processes on 3000/3001 were not stopped (3001 belongs to another application).

Browser access was initially blocked by remote debugging. The user enabled it. Local Docker/Postgres/Redis were subsequently unavailable, so Docker Desktop and the existing compose services were started without removing volumes or resetting data. The initial API-down state displayed explicit catalog/category errors, not fabricated results. With the actual API running, the UI loaded real data.

## Public Explorer and guides

- Real REST catalog displayed the two previously Active services and fee-inclusive prices: Image Generation `0.0011000 USDC`, Echo `0.0110000 USDC`.
- Search for a unique nonexistent term updated `?q=…` and showed **No matching services**. Clearing search restored the list.
- Category `test` updated the URL, returned only Echo, and browser Back restored all results.
- `?page=999` showed **This page has no services**; **Go to first page** restored the list.
- Detail rendered correct provider/fee/total, real metrics, JSON as text, and no-data values honestly. Found and fixed a duplicate `| STEAI` metadata title suffix.
- Claude Desktop / Cursor / Custom agent tabs responded to clicks and keyboard ArrowRight/Home. Cursor command contained `--client cursor` and the actual API URL. Copy displayed a success toast.
- Agent guide rendered local setup, tools, limits/recovery, troubleshooting and correct OpenAPI/Bazaar links.
- Desktop (1440 px) and mobile (390 px): DOM measurements confirmed no page-wide horizontal overflow; screenshots inspected for detail, guide, Portal checklist and earnings. Code samples/table/nav may scroll within their own regions.

## Real Provider Portal onboarding

The user personally completed wallet sign-in in the owned Chrome window; no fabricated JWT, key injection or scripted wallet-extension approval was used. Authenticated wallet: `GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN`. The exact wallet-extension dialog was handled by the user, not independently inspected by the harness.

Through the rendered UI:

1. Added `localhost:4117`. Checklist moved from 3/3 to 3/4 verified domains while the new domain was Pending.
2. Configured the signed loopback sample provider to serve the displayed verification file, clicked **Verify now**, and observed 4/4 verified domains.
3. Created **Week 3 Browser Echo 1105**, slug `week3-browser-echo-1105`, endpoint `http://localhost:4117/echo`, category `test`, price `0.01`, connected payout wallet, and JSON input/output examples. Service ID: `739b1619-e2f9-43b8-b70f-082ee11f60dd`.
4. Saved Draft, clicked **Publish**, and observed **2 of 4 loaded services active**. **View in Explorer** appeared for the Active service only.
5. Public detail immediately showed its stored description/examples, `0.0100000 + 0.0010000 = 0.0110000 USDC` and no invented activity rating.
6. Opened Earnings: real owner-scoped balances/history and Stellar Expert links were present. Payout execution was explicitly **Disabled** in the isolated API, not implied healthy/running.
7. Mobile Portal checklist and earnings layout remained readable with no page overflow. Loading wallet status remained **Checking…** until the API result, rather than reporting false readiness.

This browser session itself did not create a payment or payout. The [actual Claude model follow-up](week-3-model-evidence.md) separately completed one payment and same-reservation recovery against this service. Afterward the Portal Edit → Save draft flow returned this temporary service to Draft; its public catalog endpoint returned 404. Owned tabs and test processes were closed/stopped. Domain/service records and payment history are preserved, not deleted; private bridge caps are zero. Full cleanup status is recorded in the main runbook.
