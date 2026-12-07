import {
  EnumFieldOptional,
  NumberFieldOptional,
} from '@/common/decorators/field.decorators';
import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { DEFAULT_PAGE_LIMIT, Order } from '@/constants/app.constant';

export class EarningsPageReqDto extends PageOptionsDto {
  @NumberFieldOptional({
    min: 1,
    max: 100,
    int: true,
    default: DEFAULT_PAGE_LIMIT,
  })
  readonly limit?: number = DEFAULT_PAGE_LIMIT;

  @NumberFieldOptional({
    min: 1,
    max: Math.floor(Number.MAX_SAFE_INTEGER / 100),
    int: true,
    default: 1,
  })
  readonly page?: number = 1;

  @EnumFieldOptional(() => Order, { default: Order.DESC })
  readonly order?: Order = Order.DESC;
}
