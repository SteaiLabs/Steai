import { Module } from '@nestjs/common';
import { ProviderDomainModule } from './domains/provider-domain.module';
import { ProviderServiceModule } from './services/provider-service.module';

@Module({
  imports: [ProviderDomainModule, ProviderServiceModule],
  exports: [ProviderDomainModule, ProviderServiceModule],
})
export class ProviderModule {}
