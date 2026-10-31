import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { X402Module } from '@/libs/x402/x402.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  imports: [TypeOrmModule.forFeature([ServiceEntity]), X402Module],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
