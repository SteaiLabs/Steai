import type { ReactElement } from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";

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
      className="mt-5 flex flex-col gap-4 border-t pt-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-muted-foreground tabular-nums" role="status">
        {totalRecords} records ·{" "}
        {totalPages === 0 ? "No pages" : `Page ${currentPage} of ${totalPages}`}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button
          size="sm"
          variant="outline"
          aria-label={`Previous ${label.toLowerCase()} page`}
          disabled={isFetching || currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          Previous
        </Button>
        <Button
          size="sm"
          variant="secondary"
          aria-label={`Next ${label.toLowerCase()} page`}
          disabled={isFetching || currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Next
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
