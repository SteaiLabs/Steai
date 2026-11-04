import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { PayoutModule } from '@/api/payout/payout.module';
import { SettlementRecoveryModule } from '@/api/payout/settlement-recovery.module';
import { PaymentsSchedulerService } from './payments-scheduler.service';
import { PAYMENT_JOB_OPTIONS, PAYMENTS_QUEUE } from './payments.constants';
import { PaymentsProcessor } from './payments.processor';

@Module({
  imports: [
    BullModule.registerQueue({
      name: PAYMENTS_QUEUE,
      defaultJobOptions: PAYMENT_JOB_OPTIONS,
    }),
    PayoutModule,
    SettlementRecoveryModule,
  ],
  providers: [PaymentsProcessor, PaymentsSchedulerService],
})
export class BackgroundModule {}
