import {
  StellarAddressField,
  StringField,
  StringFieldOptional,
} from '@/common/decorators/field.decorators';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsObject, IsOptional, IsUrl, Max, Min } from 'class-validator';

export class CreateServiceReqDto {
  @StringField({ maxLength: 100 })
  readonly name: string;

  @StringField({ maxLength: 100, toLowerCase: true })
  readonly slug: string;

  @StringFieldOptional({ maxLength: 10_000 })
  readonly description?: string;

  @StringFieldOptional({ maxLength: 50 })
  readonly category?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  readonly inputFormat?: Record<string, unknown>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  readonly outputFormat?: Record<string, unknown>;

  @StringField({ maxLength: 2048 })
  @IsUrl({ require_protocol: true, require_tld: false })
  readonly endpointUrl: string;

  @StringField({ maxLength: 32 })
  readonly price: string;

  @StellarAddressField()
  readonly payoutWallet: string;

  @ApiPropertyOptional({ default: 30_000, minimum: 1, maximum: 120_000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120_000)
  readonly timeoutMs?: number;
}
