import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job } from 'bullmq';

import { PayoutTrigger } from '@/api/payout/entities/payout-batch.entity';
import { PayoutService } from '@/api/payout/payout.service';
import { ReconciliationService } from '@/api/payout/reconciliation.service';
import { SettlementRecoveryService } from '@/api/payout/settlement-recovery.service';
import type { AllConfigType } from '@/config/config.type';
import { PAYMENT_JOB, PAYMENTS_QUEUE } from './payments.constants';

type PaymentsJobResult = {
  status: 'completed' | 'disabled' | 'pending' | 'skipped';
};

@Processor(PAYMENTS_QUEUE, { concurrency: 1, maxStalledCount: 1 })
export class PaymentsProcessor
  extends WorkerHost
  implements BeforeApplicationShutdown
{
  private readonly logger = new Logger(PaymentsProcessor.name);

  constructor(
    private readonly recovery: SettlementRecoveryService,
    private readonly reconciliation: ReconciliationService,
    private readonly payout: PayoutService,
    private readonly config: ConfigService<AllConfigType>,
  ) {
    super();
  }

  async process(job: Job): Promise<PaymentsJobResult> {
    if (
      !Object.values(PAYMENT_JOB).includes(
        job.name as (typeof PAYMENT_JOB)[keyof typeof PAYMENT_JOB],
      )
    )
      throw new UnrecoverableError('Unsupported payments job');
    try {
      switch (job.name) {
        case PAYMENT_JOB.RECOVERY:
          await this.recovery.run();
          return { status: 'completed' };
        case PAYMENT_JOB.RECONCILE:
          await this.reconciliation.run();
          return { status: 'completed' };
        default: {
          // Also protects leftover waiting/retry jobs after schedules are removed.
          if (!this.config.getOrThrow('payout.enabled', { infer: true }))
            return { status: 'disabled' };
          const summary = await this.payout.run(
            job.name === PAYMENT_JOB.THRESHOLD
              ? PayoutTrigger.THRESHOLD
              : PayoutTrigger.SCHEDULE,
          );
          if (summary.status === 'error') throw new Error('Payout run failed');
          return {
            status:
              summary.status === 'complete'
                ? 'completed'
                : summary.status === 'pending'
                  ? 'pending'
                  : summary.status === 'disabled'
                    ? 'disabled'
                    : 'skipped',
          };
        }
      }
    } catch {
      // BullMQ stores failure messages/stack and return values in Redis. Neither
      // exceptions nor full recovery/reconciliation reports belong in the queue.
      throw new Error('Payments job failed');
    }
  }

  @OnWorkerEvent('failed')
  onFailed(): void {
    this.logger.warn('Payments job attempt failed');
  }

  @OnWorkerEvent('error')
  onWorkerError(): void {
    this.logger.error('Payments worker connection/runtime error');
  }

  async beforeApplicationShutdown(): Promise<void> {
    // Drain before TypeORM/queue connections close in onApplicationShutdown.
    // Nest BullMQ also closes this worker; Worker.close() is idempotent.
    try {
      await this.worker.close();
    } catch {
      this.logger.error('Payments worker shutdown failed');
    }
  }
}
