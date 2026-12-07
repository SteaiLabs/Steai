import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** One field-level validation problem. */
export class ErrorDetailDto {
  @ApiPropertyOptional()
  property: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  message: string;
}

/** Body of every error response produced by the global exception filter. */
export class ErrorDto {
  @ApiProperty()
  timestamp: string;

  @ApiProperty()
  statusCode: number;

  @ApiProperty()
  error: string;

  @ApiPropertyOptional()
  errorCode?: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({ type: ErrorDetailDto, isArray: true })
  details?: ErrorDetailDto[];

  /** Only set when APP_DEBUG is enabled. */
  stack?: string;

  /** Only set when APP_DEBUG is enabled. */
  trace?: Error | unknown;
}
