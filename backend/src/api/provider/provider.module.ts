import { Module } from '@nestjs/common';

import { EarningsModule } from '@/api/payout/earnings.module';
import { ProviderDomainModule } from './domains/provider-domain.module';
import { ProviderServiceModule } from './services/provider-service.module';

@Module({
  imports: [ProviderDomainModule, ProviderServiceModule, EarningsModule],
  exports: [ProviderDomainModule, ProviderServiceModule],
})
export class ProviderModule {}
