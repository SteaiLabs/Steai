import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { StellarAccountService } from '@/api/stellar/stellar-account.service';
import { StellarModule } from '@/infra/stellar/stellar.module';
import { PayoutBatchEntity } from './entities/payout-batch.entity';
import { PayoutEntity } from './entities/payout.entity';
import { PayoutService } from './payout.service';
import { ReconciliationModule } from './reconciliation.module';

/** Controller-free providers for the CLI and step-8 worker; no jobs registered here. */
@Module({
  imports: [
    CacheModule.register({ ttl: 5_000 }),
    TypeOrmModule.forFeature([
      ServiceRequestEntity,
      PayoutBatchEntity,
      PayoutEntity,
    ]),
    StellarModule,
    ReconciliationModule,
  ],
  providers: [StellarAccountService, PayoutService],
  exports: [PayoutService, ReconciliationModule],
})
export class PayoutModule {}
