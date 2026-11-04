import type { JobsOptions } from 'bullmq';

export const PAYMENTS_QUEUE = 'payments';
export const PAYMENT_JOB = {
  RECOVERY: 'settlement-recovery',
  THRESHOLD: 'payout-threshold',
  SCHEDULE: 'payout-schedule',
  RECONCILE: 'reconciliation',
} as const;

export const PAYMENT_SCHEDULER = {
  RECOVERY: 'payments-settlement-recovery-v1',
  THRESHOLD: 'payments-payout-threshold-v1',
  SCHEDULE: 'payments-payout-schedule-v1',
  RECONCILE: 'payments-reconciliation-v1',
} as const;

export const PAYMENT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 100 },
  removeOnFail: { age: 604_800, count: 100 },
};
