import { StellarAddressField } from '@/common/decorators/field.decorators';

export class StellarAccountReqDto {
  @StellarAddressField()
  address: string;
}
