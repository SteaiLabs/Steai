import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { GatewayRequestStore } from '@/api/gateway/gateway-request.store';
import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { StellarModule } from '@/infra/stellar/stellar.module';
import { X402Module } from '@/infra/x402/x402.module';
import { SettlementRecoveryService } from './settlement-recovery.service';

/** No gateway controllers/guards in the worker dependency graph. */
@Module({
  imports: [
    TypeOrmModule.forFeature([ServiceRequestEntity]),
    StellarModule,
    X402Module,
  ],
  providers: [GatewayRequestStore, SettlementRecoveryService],
  exports: [SettlementRecoveryService],
})
export class SettlementRecoveryModule {}
