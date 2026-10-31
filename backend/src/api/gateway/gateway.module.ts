import { ServiceRequestEntity } from '@/api/provider/entities/service-request.entity';
import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { StellarModule } from '@/api/stellar/stellar.module';
import { X402Module } from '@/libs/x402/x402.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GatewayInfoController } from './gateway-info.controller';
import { GatewayController } from './gateway.controller';
import { GatewayService } from './gateway.service';
import { ProviderForwarderService } from './provider-forwarder.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ServiceEntity, ServiceRequestEntity]),
    StellarModule,
    X402Module,
  ],
  controllers: [GatewayController, GatewayInfoController],
  providers: [GatewayService, ProviderForwarderService],
})
export class GatewayModule {}
