import { StellarAddressField } from '@/common/decorators/field.decorators';

export class StellarChallengeReqDto {
  @StellarAddressField()
  address: string;
}
