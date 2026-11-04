import { ConfigService } from '@nestjs/config';

import { PaymentsSchedulerService } from './payments-scheduler.service';
import {
  PAYMENT_JOB,
  PAYMENT_JOB_OPTIONS,
  PAYMENT_SCHEDULER,
} from './payments.constants';

function setup(enabled = true) {
  const schedules = new Map<string, unknown>();
  const queue = {
    upsertJobScheduler: jest.fn(async (id, repeat, template) => {
      schedules.set(id, { repeat, template });
    }),
    removeJobScheduler: jest.fn(async (id) => schedules.delete(id)),
  };
  const payout = {
    enabled,
    settlementRecoveryIntervalMs: 60_000,
    reconcileIntervalMs: 600_000,
    intervalMs: 300_000,
  };
  const config = new ConfigService({ payout });
  const service = new PaymentsSchedulerService(queue as never, config as never);
  return { service, schedules, queue, payout };
}

describe('PaymentsSchedulerService', () => {
  it('upserts stable scheduler IDs with bounded retries and empty data', async () => {
    const s = setup();
    await s.service.onApplicationBootstrap();
    expect([...s.schedules.keys()].sort()).toEqual(
      Object.values(PAYMENT_SCHEDULER).sort(),
    );
    expect(s.queue.upsertJobScheduler.mock.calls).toEqual([
      [
        PAYMENT_SCHEDULER.RECOVERY,
        { every: 60_000 },
        { name: PAYMENT_JOB.RECOVERY, data: {}, opts: PAYMENT_JOB_OPTIONS },
      ],
      [
        PAYMENT_SCHEDULER.RECONCILE,
        { every: 600_000 },
        { name: PAYMENT_JOB.RECONCILE, data: {}, opts: PAYMENT_JOB_OPTIONS },
      ],
      [
        PAYMENT_SCHEDULER.THRESHOLD,
        { every: 60_000 },
        { name: PAYMENT_JOB.THRESHOLD, data: {}, opts: PAYMENT_JOB_OPTIONS },
      ],
      [
        PAYMENT_SCHEDULER.SCHEDULE,
        { every: 300_000 },
        { name: PAYMENT_JOB.SCHEDULE, data: {}, opts: PAYMENT_JOB_OPTIONS },
      ],
    ]);
    expect(PAYMENT_JOB_OPTIONS).toMatchObject({
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 100 },
    });
  });

  it('updates the same schedules on restart without duplicates and respects configured intervals', async () => {
    const s = setup();
    await s.service.onApplicationBootstrap();
    s.payout.intervalMs = 450_000;
    s.payout.settlementRecoveryIntervalMs = 90_000;
    s.payout.reconcileIntervalMs = 900_000;
    await s.service.onApplicationBootstrap();
    expect(s.schedules.size).toBe(4);
    expect(s.schedules.get(PAYMENT_SCHEDULER.SCHEDULE)).toMatchObject({
      repeat: { every: 450_000 },
    });
    expect(s.schedules.get(PAYMENT_SCHEDULER.RECOVERY)).toMatchObject({
      repeat: { every: 90_000 },
    });
    expect(s.schedules.get(PAYMENT_SCHEDULER.RECONCILE)).toMatchObject({
      repeat: { every: 900_000 },
    });
  });

  it('disabled restarts remove previous payout schedules, retain maintenance, and re-enable idempotently', async () => {
    const s = setup();
    await s.service.onApplicationBootstrap();
    s.payout.enabled = false;
    await s.service.onApplicationBootstrap();
    await s.service.onApplicationBootstrap();
    expect([...s.schedules.keys()].sort()).toEqual(
      [PAYMENT_SCHEDULER.RECOVERY, PAYMENT_SCHEDULER.RECONCILE].sort(),
    );
    expect(s.queue.removeJobScheduler.mock.calls).toEqual([
      [PAYMENT_SCHEDULER.THRESHOLD],
      [PAYMENT_SCHEDULER.SCHEDULE],
      [PAYMENT_SCHEDULER.THRESHOLD],
      [PAYMENT_SCHEDULER.SCHEDULE],
    ]);
    s.payout.enabled = true;
    await s.service.onApplicationBootstrap();
    expect(s.schedules.size).toBe(4);
  });

  it('sanitizes Redis setup errors', async () => {
    const s = setup(false);
    s.queue.removeJobScheduler.mockRejectedValue(
      new Error('private credentials and template'),
    );
    await expect(s.service.onApplicationBootstrap()).rejects.toThrow(
      'Payments scheduler setup failed',
    );
    expect(s.queue.upsertJobScheduler).not.toHaveBeenCalled();
  });
});
