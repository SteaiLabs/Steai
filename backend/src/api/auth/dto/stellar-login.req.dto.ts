import { StringField } from '@/common/decorators/field.decorators';

export class StellarLoginReqDto {
  @StringField()
  transaction: string;
}
