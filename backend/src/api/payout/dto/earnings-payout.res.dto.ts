import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';

import {
  DateField,
  EnumField,
  NumberField,
  StringField,
  UUIDField,
} from '@/common/decorators/field.decorators';
import {
  PayoutBatchStatus,
  PayoutTrigger,
  ReconciliationStatus,
} from '../entities/payout-batch.entity';
import { PayoutStatus } from '../entities/payout.entity';

@Exclude()
export class EarningsBatchResDto {
  @EnumField(() => PayoutBatchStatus)
  @Expose()
  status: PayoutBatchStatus;

  @EnumField(() => PayoutTrigger)
  @Expose()
  trigger: PayoutTrigger;

  @StringField()
  @Expose()
  network: string;

  @StringField({ nullable: true })
  @Expose()
  txHash: string | null;

  @EnumField(() => ReconciliationStatus)
  @Expose()
  reconciliationStatus: ReconciliationStatus;

  @DateField({ nullable: true })
  @Expose()
  submittedAt: Date | null;

  @DateField({ nullable: true })
  @Expose()
  confirmedAt: Date | null;
}

@Exclude()
export class EarningsPayoutResDto {
  @UUIDField()
  @Expose()
  id: string;

  @UUIDField()
  @Expose()
  batchId: string;

  @StringField()
  @Expose()
  payoutWallet: string;

  @StringField()
  @Expose()
  amount: string;

  @NumberField({ int: true })
  @Expose()
  requestCount: number;

  @EnumField(() => PayoutStatus)
  @Expose()
  status: PayoutStatus;

  @DateField()
  @Expose()
  createdAt: Date;

  @ApiProperty({ type: EarningsBatchResDto, nullable: true })
  @Type(() => EarningsBatchResDto)
  @Expose()
  batch: EarningsBatchResDto | null;
}
