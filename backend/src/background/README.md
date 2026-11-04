# Payments worker (step 8)

Only `BackgroundModule` registers the `payments` queue, `PaymentsProcessor`, and `PaymentsSchedulerService`. The API module graph contains no payout executor, processor, or scheduler; it can serve earnings while `PAYOUT_ENABLED=true` without executing payments. The worker imports controller-free payout/recovery modules; gateway controllers and API auth guards are not worker dependencies.

| Stable scheduler ID | Job name | Interval |
| --- | --- | --- |
| `payments-settlement-recovery-v1` | `settlement-recovery` | `SETTLEMENT_RECOVERY_INTERVAL_MS` (60000) |
| `payments-payout-threshold-v1` | `payout-threshold` | 60000 |
| `payments-payout-schedule-v1` | `payout-schedule` | `PAYOUT_INTERVAL_MS` (300000) |
| `payments-reconciliation-v1` | `reconciliation` | `RECONCILE_INTERVAL_MS` (600000) |

Scheduler templates use empty data, at most 3 attempts, exponential 5-second backoff, and bounded completed/failed retention (100 jobs each). The worker has concurrency 1 and at most one stalled-job recovery; the payout service still holds its cross-process treasury lock. BullMQ's installed version is 5.81.5: `upsertJobScheduler` reuses these IDs on restart/config changes. A newly inserted interval scheduler produces its first job immediately; subsequent upserts retain the repeat cadence. Actual execution also depends on worker availability and earlier jobs, so earnings does not promise an exact next execution time.

When payouts are disabled, startup removes both prior payout schedulers and continues to upsert recovery/reconciliation. The processor separately checks the enable flag so leftover waiting/retry payout jobs return `disabled` without invoking `PayoutService`. Deployment config changes are per-process: stop old enabled workers before rolling out a disabled configuration; deleting a scheduler is not cancellation of an already running job.

BullMQ return values contain only a small status (`completed`, `disabled`, `pending`, `skipped`); full reports, provider results, auth/token data, XDR, identities, and exceptions are never returned to Redis/logs. Payout `error` and thrown service errors become sanitized retryable failures. Pending/busy payouts wait for a later scheduled observation rather than immediate retries. Unsupported job names fail unrecoverably without echoing their input.

The API/worker bootstraps enable Nest shutdown hooks. `PaymentsProcessor.beforeApplicationShutdown` awaits `worker.close()` to stop new work and drain the active job before TypeORM/queue connection teardown. Schedulers are not removed on normal shutdown (another replica may still use them).

Safe smoke example: start API and worker with `PAYOUT_ENABLED=false` and a unique `REDIS_PREFIX`; verify only maintenance schedulers exist and an old payout job returns `disabled`. Do not run an enabled worker for live-transfer verification before the approved step 12.

References verified via Context7 `/taskforcesh/bullmq/v5.81.5` and installed Nest BullMQ 10.2.3: [job schedulers](https://github.com/taskforcesh/bullmq/blob/v5.81.5/docs/gitbook/guide/job-schedulers/README.md), [graceful shutdown](https://github.com/taskforcesh/bullmq/blob/v5.81.5/docs/gitbook/guide/workers/graceful-shutdown.md).
