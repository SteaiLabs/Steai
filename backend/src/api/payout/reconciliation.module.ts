import { Module } from '@nestjs/common';

import { StellarModule } from '@/libs/stellar/stellar.module';
import { ReconciliationService } from './reconciliation.service';

/** Controller-free: safe to import from the CLI and, later, a worker. */
@Module({
  imports: [StellarModule],
  providers: [ReconciliationService],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}
