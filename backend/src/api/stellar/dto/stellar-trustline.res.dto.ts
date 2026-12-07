import { Exclude, Expose } from 'class-transformer';

import { StringField } from '@/common/decorators/field.decorators';

@Exclude()
export class StellarTrustlineResDto {
  @Expose()
  @StringField()
  transaction: string;

  @Expose()
  @StringField()
  networkPassphrase: string;
}
