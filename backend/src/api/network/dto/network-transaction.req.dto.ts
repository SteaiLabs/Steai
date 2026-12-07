import { StringField } from '@/common/decorators/field.decorators';

export class StellarTransactionReqDto {
  @StringField()
  transaction: string;
}
