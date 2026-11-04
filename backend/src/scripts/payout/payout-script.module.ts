import { Module } from '@nestjs/common';

import { PayoutModule } from '@/api/payout/payout.module';
import { ReconciliationScriptModule } from './reconciliation-script.module';

@Module({ imports: [ReconciliationScriptModule, PayoutModule] })
export class PayoutScriptModule {}
