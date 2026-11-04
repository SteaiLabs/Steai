import type { ReactElement } from "react";

import type { OffsetPagination } from "@/schemas/common.schema";

import { Button } from "@/ui";

export function EarningsPagination({
  label,
  pagination,
  isFetching,
  onPageChange
}: {
  label: string;
  pagination: OffsetPagination;
  isFetching: boolean;
  onPageChange: (page: number) => void;
}): ReactElement {
  const { currentPage, totalPages, totalRecords } = pagination;
  return (
    <nav
      aria-label={`${label} pagination`}
      className="flex flex-wrap items-center justify-between gap-3 pt-4"
    >
      <p className="text-sm text-muted-foreground" role="status">
        {totalRecords} records ·{" "}
        {totalPages === 0 ? "No pages" : `Page ${currentPage} of ${totalPages}`}
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          aria-label={`Previous ${label.toLowerCase()} page`}
          disabled={isFetching || currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Next ${label.toLowerCase()} page`}
          disabled={isFetching || currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
