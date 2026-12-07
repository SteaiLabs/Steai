import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { OffsetPaginationDto } from './offset-pagination.dto';

/** Response envelope for offset-paginated list endpoints. */
export class OffsetPaginatedDto<TData> {
  @ApiProperty({ type: [Object] })
  @Expose()
  readonly data: TData[];

  @ApiProperty()
  @Expose()
  pagination: OffsetPaginationDto;

  constructor(data: TData[], pagination: OffsetPaginationDto) {
    this.data = data;
    this.pagination = pagination;
  }
}
