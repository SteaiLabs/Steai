"use client";

import { useState, type ReactElement } from "react";

import { StarGlyph } from "@/components/shared";
import { EarningsPagination } from "@/features/earnings/components/earnings-pagination/EarningsPagination";
import { EarningsPanel } from "@/features/earnings/components/earnings-panel/EarningsPanel";
import { RequestTable } from "@/features/earnings/components/earnings-requests/RequestTable";
import { useEarningsRequests } from "@/features/earnings/hooks/use-earnings";

export function EarningsRequests({ ownerId }: { ownerId: string }): ReactElement {
  const [page, setPage] = useState(1);
  const query = useEarningsRequests(ownerId, { page, limit: 10, order: "DESC" });
  return (
    <EarningsPanel
      id="earnings-requests"
      title="Request history"
      description="Original amount snapshots. Settled means collection, not provider payout. Service names reflect the latest stored name."
      isPending={query.isPending}
      isFetching={query.isFetching}
      error={query.error}
      onRefresh={() => void query.refetch()}
    >
      {query.data && (
        <>
          {query.data.data.length === 0 ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed bg-hero-glow p-8 text-center">
              <span className="rounded-2xl bg-secondary p-3">
                <StarGlyph className="size-7" />
              </span>
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                {query.data.pagination.totalRecords === 0
                  ? "No requests recorded yet."
                  : "No requests on this page. Use Previous to return to earlier pages."}
              </p>
            </div>
          ) : (
            <RequestTable requests={query.data.data} />
          )}
          <EarningsPagination
            label="Requests"
            pagination={query.data.pagination}
            isFetching={query.isFetching}
            onPageChange={setPage}
          />
        </>
      )}
    </EarningsPanel>
  );
}
