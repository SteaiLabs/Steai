import {
  NumberFieldOptional,
  StringFieldOptional,
} from '@/common/decorators/field.decorators';
import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { Transform } from 'class-transformer';

export class CatalogQueryReqDto extends PageOptionsDto {
  @NumberFieldOptional({ min: 1, max: 100, int: true, default: 20 })
  readonly limit?: number = 20;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @StringFieldOptional({ minLength: 0, maxLength: 200 })
  q?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @StringFieldOptional({ minLength: 0, maxLength: 50 })
  category?: string;
}
