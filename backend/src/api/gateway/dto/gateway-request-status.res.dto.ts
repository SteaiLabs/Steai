import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Explicit allowlist: never serialize ServiceRequestEntity into a public API. */
export class GatewayRequestStatusResDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ example: 'settle_unknown' })
  status!: string;

  @ApiProperty({
    oneOf: [{ type: 'boolean' }, { type: 'string', enum: ['unknown'] }],
  })
  charged!: boolean | 'unknown';

  @ApiProperty({ type: String, nullable: true })
  txHash!: string | null;

  @ApiProperty({ type: String, nullable: true })
  explorerUrl!: string | null;

  @ApiPropertyOptional({
    description:
      'Confirmed provider result; only returned to the off-chain result-token holder.',
  })
  result?: unknown;
}
