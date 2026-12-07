import { Exclude, Expose } from 'class-transformer';

import { ServiceRequestStatus } from '@/api/provider/entities/service-request.entity';
import {
  DateField,
  EnumField,
  StringField,
  UUIDField,
} from '@/common/decorators/field.decorators';
import { EarningsStatus } from '../earnings.state';
import { ReconciliationStatus } from '../entities/payout-batch.entity';

@Exclude()
export class EarningsRequestResDto {
  @UUIDField()
  @Expose()
  id: string;

  @StringField()
  @Expose()
  requestId: string;

  @UUIDField()
  @Expose()
  serviceId: string;

  @StringField({ nullable: true })
  @Expose()
  serviceName: string | null;

  @StringField()
  @Expose()
  providerAmount: string;

  @StringField()
  @Expose()
  feeAmount: string;

  @StringField()
  @Expose()
  totalAmount: string;

  @EnumField(() => ServiceRequestStatus)
  @Expose()
  status: ServiceRequestStatus;

  @EnumField(() => ReconciliationStatus)
  @Expose()
  reconciliationStatus: ReconciliationStatus;

  @EnumField(() => EarningsStatus)
  @Expose()
  earningsStatus: EarningsStatus;

  @UUIDField({ nullable: true })
  @Expose()
  payoutId: string | null;

  @StringField({ nullable: true })
  @Expose()
  txHash: string | null;

  @DateField()
  @Expose()
  createdAt: Date;

  @DateField({ nullable: true })
  @Expose()
  settledAt: Date | null;
}
