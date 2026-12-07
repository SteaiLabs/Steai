import {
  NumberField,
  StringField,
  StringFieldOptional,
} from '@/common/decorators/field.decorators';
import { Exclude, Expose } from 'class-transformer';

@Exclude()
export class GatewayInfoResDto {
  @StringField()
  @Expose()
  network: string;

  @StringFieldOptional({ nullable: true })
  @Expose()
  treasuryAddress?: string | null;

  @StringFieldOptional({ nullable: true })
  @Expose()
  signingPublicKey?: string | null;

  @NumberField({ int: true })
  @Expose()
  platformFeeBps: number;

  @StringField()
  @Expose()
  paymentAsset: string;

  @StringField()
  @Expose()
  status: 'available' | 'unavailable';
}
