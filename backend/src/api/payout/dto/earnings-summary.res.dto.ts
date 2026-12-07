import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';

import {
  BooleanField,
  DateField,
  NumberField,
  StringField,
} from '@/common/decorators/field.decorators';

@Exclude()
export class EarningsTotalResDto {
  @StringField({
    description: 'Provider amount in USDC, exactly seven decimal places',
  })
  @Expose()
  amount: string;

  @NumberField({ int: true, min: 0 })
  @Expose()
  requestCount: number;
}

@Exclude()
export class EarningsSummaryResDto {
  @ApiProperty({ type: EarningsTotalResDto })
  @Type(() => EarningsTotalResDto)
  @Expose()
  pending: EarningsTotalResDto;

  @ApiProperty({ type: EarningsTotalResDto })
  @Type(() => EarningsTotalResDto)
  @Expose()
  inPayout: EarningsTotalResDto;

  @ApiProperty({ type: EarningsTotalResDto })
  @Type(() => EarningsTotalResDto)
  @Expose()
  paid: EarningsTotalResDto;

  @ApiProperty({ type: EarningsTotalResDto })
  @Type(() => EarningsTotalResDto)
  @Expose()
  unresolved: EarningsTotalResDto;

  @ApiProperty({ type: EarningsTotalResDto })
  @Type(() => EarningsTotalResDto)
  @Expose()
  unverified: EarningsTotalResDto;

  @ApiProperty({ type: EarningsTotalResDto })
  @Type(() => EarningsTotalResDto)
  @Expose()
  notPayable: EarningsTotalResDto;

  @BooleanField()
  @Expose()
  payoutsEnabled: boolean;

  @NumberField({ int: true, min: 1 })
  @Expose()
  payoutIntervalMs: number;

  @DateField({
    nullable: true,
    description: 'Unknown; configuration is not an execution schedule',
  })
  @Expose()
  nextScheduledAt: Date | null;
}
