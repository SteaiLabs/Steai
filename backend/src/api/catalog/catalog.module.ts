import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { X402Module } from '@/infra/x402/x402.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogFormatsController } from './catalog-formats.controller';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { DiscoveryController } from './discovery.controller';
import { DiscoveryService } from './discovery.service';

@Module({
  imports: [TypeOrmModule.forFeature([ServiceEntity]), X402Module],
  controllers: [
    CatalogController,
    CatalogFormatsController,
    DiscoveryController,
  ],
  providers: [CatalogService, DiscoveryService],
})
export class CatalogModule {}
