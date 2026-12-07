import {
  NumberField,
  StringFieldOptional,
} from '@/common/decorators/field.decorators';

/** Bazaar uses limit/offset, rather than the application's page/limit wrapper. */
export class DiscoveryQueryReqDto {
  @StringFieldOptional({ maxLength: 32, example: 'http' })
  type?: string;

  @NumberField({ int: true, min: 1, max: 100, required: false, default: 20 })
  limit = 20;

  @NumberField({
    int: true,
    min: 0,
    max: Number.MAX_SAFE_INTEGER,
    required: false,
    default: 0,
  })
  offset = 0;
}
