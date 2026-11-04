import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';

import type { AllConfigType } from '@/config/config.type';
import {
  PAYMENT_JOB,
  PAYMENT_JOB_OPTIONS,
  PAYMENT_SCHEDULER,
  PAYMENTS_QUEUE,
} from './payments.constants';

@Injectable()
export class PaymentsSchedulerService implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(PAYMENTS_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService<AllConfigType>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const payout = this.config.getOrThrow('payout', { infer: true });
    try {
      // Remove old payout schedules before adding maintenance jobs. Existing
      // queued payout jobs are also guarded by the disabled processor.
      if (!payout.enabled) {
        await this.queue.removeJobScheduler(PAYMENT_SCHEDULER.THRESHOLD);
        await this.queue.removeJobScheduler(PAYMENT_SCHEDULER.SCHEDULE);
      }
      const schedules = [
        {
          id: PAYMENT_SCHEDULER.RECOVERY,
          name: PAYMENT_JOB.RECOVERY,
          every: payout.settlementRecoveryIntervalMs,
        },
        {
          id: PAYMENT_SCHEDULER.RECONCILE,
          name: PAYMENT_JOB.RECONCILE,
          every: payout.reconcileIntervalMs,
        },
        ...(payout.enabled
          ? [
              {
                id: PAYMENT_SCHEDULER.THRESHOLD,
                name: PAYMENT_JOB.THRESHOLD,
                every: 60_000,
              },
              {
                id: PAYMENT_SCHEDULER.SCHEDULE,
                name: PAYMENT_JOB.SCHEDULE,
                every: payout.intervalMs,
              },
            ]
          : []),
      ];
      for (const schedule of schedules) {
        await this.queue.upsertJobScheduler(
          schedule.id,
          { every: schedule.every },
          {
            name: schedule.name,
            data: {},
            opts: PAYMENT_JOB_OPTIONS,
          },
        );
      }
    } catch {
      // Redis errors or job templates must never get serialized into logs.
      throw new Error('Payments scheduler setup failed');
    }
  }
}
