import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import payoutConfig from '@/api/payout/config/payout.config';
import { ReconciliationModule } from '@/api/payout/reconciliation.module';
import appConfig from '@/config/app.config';
import type { AllConfigType } from '@/config/config.type';
import databaseConfig from '@/infra/database/config/database.config';
import { TypeOrmConfigService } from '@/infra/database/typeorm-config.service';
import stellarConfig from '@/infra/stellar/config/stellar.config';
import x402Config from '@/infra/x402/config/x402.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      load: [
        appConfig,
        databaseConfig,
        stellarConfig,
        x402Config,
        payoutConfig,
      ],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AllConfigType>) => ({
        ...new TypeOrmConfigService(config).createTypeOrmOptions(),
        synchronize: false,
        keepConnectionAlive: false,
      }),
    }),
    ReconciliationModule,
  ],
})
export class ReconciliationScriptModule {}
