# Reconciliation (step 6)

`pnpm --filter @steai/backend reconcile:run [--csv PATH]` observes Stellar testnet, annotates reconciliation/proof metadata, and saves a `reconciliation_run`. It does **not** submit transactions, call providers, or release payout assignments. CSV paths must be new files; exports are mode `0600`, explicitly allowlisted, quoted, and spreadsheet-formula escaped. External environment overrides are preserved by `env-cmd --no-override`.

`ReconciliationModule` is controller-free and does not import `GatewayModule`, API guards, Redis, or background jobs. `ReconciliationService.run()` returns counts, atomic integer totals, safe issue identifiers/reasons, snapshot coverage, and allowlisted payment records. The CLI renders decimal USDC Markdown/CSV. Signed XDR, auth digests, cached results, capabilities, and payment-response headers are never exported.

## Evidence and totals

- Valid durable transfer/payout proof is revalidated locally and reused without transaction RPC. Transport/network/freshness failures remain `PENDING`; `NOT_FOUND` means unavailable history, **not unpaid**. Duplicate settled transaction hashes are never credited twice.
- Provider + fee must equal total in integer atomic units. Only `SETTLED`/`MATCHED` receipts contribute confirmed received/fees/provider liabilities. Unverified settled receipts and uncertain settlements are reported separately; incomplete coverage is not a zero-liability assertion.
- Legacy auth is backfilled only for explicitly `LEGACY_INFERRED` rows, from their recorded successful transaction, matching stored payer/amount and every non-null identity field. Proof records auth provenance. Existing ownership/wallet snapshot provenance is never changed, nor are result capabilities invented.
- Confirmed payouts require successful treasury-sourced USDC payment operations matching the exact payout-row multiset and each payout's request assignments. Reservations remain unpaid until their batch is confirmed and matched. Proofs survive RPC retention.
- Treasury balance is a fresh chain observation, not an atomic cross-system snapshot. Fees, unrelated deposits, and receipts after the database snapshot can explain surplus. Surplus is not a mismatch. Missing/invalid amounts or unavailable balance are explicitly incomplete.

## Step 7 locking contract

`TREASURY_ADVISORY_LOCK` is exported from `reconciliation.service.ts`: `steai:treasury:stellar:testnet`.

Reconciliation acquires `pg_advisory_lock(hashtextextended($1, 0))` on its dedicated QueryRunner **before** beginning `REPEATABLE READ`, then commits the annotations and report from that snapshot before unlocking/releasing. Database reads are keyset-paginated in pages of 100. A concurrent gateway write conflicting with an annotation aborts the transaction rather than producing a mixed report.

The payout service must hold the **same session lock** around reservation/submission/finalization. If it invokes reconciliation first, do so **before** acquiring its own lock, then re-read eligibility/balance after acquiring the lock. Do not invoke `run()` while already holding that lock through another connection: it would deadlock. Payout eligibility must still require `SETTLED`, `MATCHED`, and no existing payout assignment. No jobs/schedulers are wired here.

## Payout service (step 7)

`PayoutModule` exports `PayoutService` and `ReconciliationModule` for the future worker. It has no controllers or schedulers. `PayoutService.run(trigger)` accepts `MANUAL`, `SCHEDULE`, or `THRESHOLD` from `PayoutTrigger`; only the threshold trigger requires the configured pending-amount threshold. The local account-status cache is in-memory, not a Redis/worker dependency.

`pnpm --filter @steai/backend payout:run` uses the manual trigger and preserves external environment values (`env-cmd --no-override`). It prints allowlisted counts, atomic-to-decimal USDC amounts, static reason codes, batch IDs and transaction links. `PAYOUT_ENABLED=false` returns before reconciliation/network/locking/submission. An enabled run additionally validates the configured testnet, SAC, treasury key, exact durable receipt proofs, integer fee splits and immutable provider/wallet snapshots.

The service reconciles before locking, then holds the same dedicated-connection treasury session lock through resume, reservation, submission and finalization. It re-reads eligible receipts, groups by provider+wallet, skips/report invalid or unreceivable destinations and below-minimum balances without reserving them, and chunks at the configured limit (at most 100 operations). Each chunk gets a fresh USDC balance check and a conservative XLM-fee preflight. It cannot build the next sequence transaction until the previous batch is conclusively resolved.

Signed XDR/hash/start-ledger/max-time, payout items, and request reservations commit atomically **before** submission. Lost commit acknowledgements stop the run. Resume always observes first and validates the stored envelope/signature/time bounds against its exact payout-row multiset and request assignments. Only the identical persisted envelope may be retried. RPC `ERROR`, `DUPLICATE`, timeouts, stale RPC and incomplete retention are not release evidence. Confirmation or conclusive on-chain failure finalizes atomically with conditional status updates; absence release additionally requires complete retained coverage and a fresh chain close past the **signed** max-time. Failures release each reservation once and stop that run rather than immediately rebuilding the failed cohort.

Operational `pending`/`error` is not proof of non-payment; never clear reservations manually. No live payout is part of the step-7 verification: use `PAYOUT_ENABLED=false ... payout:run` for a CLI smoke check. Live transfer verification is deferred to approved step 12.
