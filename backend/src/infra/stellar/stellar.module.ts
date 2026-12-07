import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { StellarService } from './stellar.service';
import { UsdcLedgerService } from './usdc-ledger.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [StellarService, UsdcLedgerService],
  exports: [StellarService, UsdcLedgerService],
})
export class StellarModule {}
