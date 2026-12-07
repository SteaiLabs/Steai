import { NetworkModule } from '@/api/network/network.module';
import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { X402Module } from '@/infra/x402/x402.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GatewayInfoController } from './gateway-info.controller';
import { GatewayRequestController } from './gateway-request.controller';
import { GatewayRequestStore } from './gateway-request.store';
import { GatewayController } from './gateway.controller';
import { GatewayService } from './gateway.service';
import { ProviderForwarderService } from './provider-forwarder.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ServiceEntity, ServiceRequestEntity]),
    NetworkModule,
    X402Module,
  ],
  controllers: [
    GatewayController,
    GatewayInfoController,
    GatewayRequestController,
  ],
  providers: [GatewayService, GatewayRequestStore, ProviderForwarderService],
  exports: [GatewayRequestStore],
})
export class GatewayModule {}
