import { NetworkModule } from '@/api/network/network.module';
import { X402Module } from '@/infra/x402/x402.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProviderDomainEntity } from '../entities/provider-domain.entity';
import { ServiceEntity } from '../entities/service.entity';
import { ProviderServiceController } from './provider-service.controller';
import { ProviderServiceService } from './provider-service.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ServiceEntity, ProviderDomainEntity]),
    NetworkModule,
    X402Module,
  ],
  controllers: [ProviderServiceController],
  providers: [ProviderServiceService],
  exports: [ProviderServiceService],
})
export class ProviderServiceModule {}
