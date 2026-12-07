import {
  DateField,
  EnumField,
  StringField,
  UUIDField,
} from '@/common/decorators/field.decorators';
import { Exclude, Expose } from 'class-transformer';
import { ProviderDomainStatus } from '../../entities/provider-domain.entity';

@Exclude()
export class ProviderDomainResDto {
  @UUIDField()
  @Expose()
  id: string;

  @UUIDField()
  @Expose()
  userId: string;

  @StringField()
  @Expose()
  host: string;

  @StringField()
  @Expose()
  verificationUrl: string;

  @StringField()
  @Expose()
  verificationContent: string;

  @EnumField(() => ProviderDomainStatus)
  @Expose()
  status: ProviderDomainStatus;

  @DateField({ nullable: true })
  @Expose()
  verifiedAt?: Date | null;

  @DateField({ nullable: true })
  @Expose()
  lastCheckedAt?: Date | null;

  @StringField({ nullable: true })
  @Expose()
  lastError?: string | null;
}
