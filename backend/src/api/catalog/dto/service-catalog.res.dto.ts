import { StringField, UUIDField } from '@/decorators/field.decorators';
import { Exclude, Expose } from 'class-transformer';

@Exclude()
export class ServiceCatalogResDto {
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
