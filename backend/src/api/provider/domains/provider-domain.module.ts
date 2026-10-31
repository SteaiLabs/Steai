import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProviderDomainEntity } from '../entities/provider-domain.entity';
import { ProviderDomainController } from './provider-domain.controller';
import { ProviderDomainService } from './provider-domain.service';

@Module({
  imports: [TypeOrmModule.forFeature([ProviderDomainEntity])],
  controllers: [ProviderDomainController],
  providers: [ProviderDomainService],
  exports: [ProviderDomainService],
})
export class ProviderDomainModule {}
