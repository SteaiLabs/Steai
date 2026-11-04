import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { EarningsController } from './earnings.controller';
import { EarningsService } from './earnings.service';
import { PayoutEntity } from './entities/payout.entity';

/** Read-only: never import payout execution, recovery, RPC, or queue modules. */
@Module({
  imports: [TypeOrmModule.forFeature([ServiceRequestEntity, PayoutEntity])],
  controllers: [EarningsController],
  providers: [EarningsService],
})
export class EarningsModule {}
