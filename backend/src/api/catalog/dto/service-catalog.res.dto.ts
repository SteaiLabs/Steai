import { StringField, UUIDField } from '@/common/decorators/field.decorators';
import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import type { CatalogStats } from '../catalog-stats';

@Exclude()
export class ServiceCatalogResDto {
  @StringField()
  @Expose()
  network: string;

  @StringField()
  @Expose()
  asset: string;

  @StringField()
  @Expose()
  updatedAt: string;

  @ApiProperty({
    type: 'object',
    properties: {
      successfulCalls30d: { type: 'integer' },
      successRate30d: { type: 'number', nullable: true },
      lastSuccessAt: { type: 'string', nullable: true },
    },
  })
  @Expose()
  stats: CatalogStats;

  @UUIDField()
  @Expose()
  id: string;

  @StringField()
  @Expose()
  slug: string;

  @StringField()
  @Expose()
  name: string;

  @StringField()
  @Expose()
  description: string;

  @StringField()
  @Expose()
  category: string;

  @Expose()
  inputFormat: Record<string, unknown>;

  @Expose()
  outputFormat: Record<string, unknown>;

  @StringField()
  @Expose()
  price: string;

  @StringField()
  @Expose()
  fee: string;

  @StringField()
  @Expose()
  totalPrice: string;

  @StringField()
  @Expose()
  callUrl: string;
}
