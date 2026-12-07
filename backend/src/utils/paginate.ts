import { OffsetPaginationDto } from '@/common/dto/offset-pagination/offset-pagination.dto';
import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { SelectQueryBuilder } from 'typeorm';

type PaginateOptions = {
  /** Skip the COUNT query; `pagination.totalRecords` is then -1. */
  skipCount?: boolean;
  /** Return every row and ignore limit/offset. */
  takeAll?: boolean;
};

/** Applies offset/limit from the request DTO and returns rows plus pagination metadata. */
export async function paginate<T>(
  builder: SelectQueryBuilder<T>,
  page: PageOptionsDto,
  { skipCount = false, takeAll = false }: PaginateOptions = {},
): Promise<[T[], OffsetPaginationDto]> {
  if (!takeAll) {
    builder.skip(page.offset).take(page.limit);
  }

  const rows = await builder.getMany();
  const total = skipCount ? -1 : await builder.getCount();

  return [rows, new OffsetPaginationDto(total, page)];
}
