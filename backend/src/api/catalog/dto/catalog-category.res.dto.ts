import { NumberField, StringField } from '@/common/decorators/field.decorators';
import { Exclude, Expose } from 'class-transformer';
@Exclude()
export class CatalogCategoryResDto {
  @StringField()
  @Expose()
  category: string;
  @NumberField({ int: true, min: 0 })
  @Expose()
  count: number;
}
