import {
  DateField,
  EnumField,
  NumberField,
  StringField,
  StringFieldOptional,
  UUIDField,
} from '@/common/decorators/field.decorators';
import { Exclude, Expose } from 'class-transformer';
import { ServiceStatus } from '../../entities/service.entity';

@Exclude()
export class ServiceResDto {
  @UUIDField()
  @Expose()
  id: string;

  @UUIDField()
  @Expose()
  userId: string;

  @StringField()
  @Expose()
  slug: string;

  @StringField()
  @Expose()
  name: string;

  @StringField()
  @Expose()
  description: string;

  @StringField()
  @Expose()
  category: string;

  @Expose()
  inputFormat: Record<string, unknown>;

  @Expose()
  outputFormat: Record<string, unknown>;

  @StringField()
  @Expose()
  endpointUrl: string;

  @StringField()
  @Expose()
  price: string;

  @StringField()
  @Expose()
  fee: string;

  @StringField()
  @Expose()
  totalPrice: string;

  @StringField()
  @Expose()
  payoutWallet: string;

  @NumberField({ int: true })
  @Expose()
  timeoutMs: number;

  @EnumField(() => ServiceStatus)
  @Expose()
  status: ServiceStatus;

  @StringFieldOptional({ nullable: true })
  @Expose()
  callUrl?: string | null;

  @DateField()
  @Expose()
  createdAt: Date;

  @DateField()
  @Expose()
  updatedAt: Date;
}
