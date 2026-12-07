import { Module } from '@nestjs/common';
import { AccountModule } from './account/account.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { GatewayModule } from './gateway/gateway.module';
import { HealthModule } from './health/health.module';
import { NetworkModule } from './network/network.module';
import { ProviderModule } from './provider/provider.module';

@Module({
  imports: [
    AccountModule,
    HealthModule,
    AuthModule,
    CatalogModule,
    GatewayModule,
    ProviderModule,
    NetworkModule,
  ],
})
export class ApiModule {}
