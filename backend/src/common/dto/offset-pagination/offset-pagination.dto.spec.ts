import { plainToInstance } from 'class-transformer';
import { OffsetPaginationDto } from './offset-pagination.dto';
import { PageOptionsDto } from './page-options.dto';

describe('OffsetPaginationDto', () => {
  it('computes page count before next and previous links', () => {
    const page = (current: number, count = 42) =>
      new OffsetPaginationDto(
        count,
        plainToInstance(PageOptionsDto, { page: current, limit: 20 }),
      );
    expect(page(1)).toMatchObject({
      currentPage: 1,
      totalPages: 3,
      nextPage: 2,
      previousPage: undefined,
    });
    expect(page(2)).toMatchObject({ nextPage: 3, previousPage: 1 });
    expect(page(3)).toMatchObject({ nextPage: undefined, previousPage: 2 });
    expect(page(4)).toMatchObject({ nextPage: undefined, previousPage: 3 });
    expect(page(1, 0)).toMatchObject({
      totalPages: 0,
      nextPage: undefined,
      previousPage: undefined,
    });
  });
});
