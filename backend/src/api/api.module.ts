import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { GatewayModule } from './gateway/gateway.module';
import { HealthModule } from './health/health.module';
import { HomeModule } from './home/home.module';
import { PostModule } from './post/post.module';
import { ProviderModule } from './provider/provider.module';
import { StellarModule } from './stellar/stellar.module';
import { UserModule } from './user/user.module';

@Module({
  imports: [
    UserModule,
    HealthModule,
    AuthModule,
    CatalogModule,
    GatewayModule,
    HomeModule,
    PostModule,
    ProviderModule,
    StellarModule,
  ],
})
export class ApiModule {}
