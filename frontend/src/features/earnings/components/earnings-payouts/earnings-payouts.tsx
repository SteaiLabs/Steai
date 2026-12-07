"use client";

import { useState, type ReactElement } from "react";

import { StarGlyph } from "@/components/shared";
import { EarningsPagination } from "@/features/earnings/components/earnings-pagination/earnings-pagination";
import { EarningsPanel } from "@/features/earnings/components/earnings-panel/earnings-panel";
import { PayoutTable } from "@/features/earnings/components/earnings-payouts/payout-table";
import { useEarningsPayouts } from "@/features/earnings/hooks/use-earnings";

export function EarningsPayouts({ ownerId }: { ownerId: string }): ReactElement {
  const [page, setPage] = useState(1);
  const query = useEarningsPayouts(ownerId, { page, limit: 10, order: "DESC" });
  return (
    <EarningsPanel
      id="earnings-payouts"
      title="Payout history"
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
                  ? "No payouts recorded yet."
                  : "No payouts on this page. Use Previous to return to earlier pages."}
              </p>
            </div>
          ) : (
            <PayoutTable payouts={query.data.data} />
          )}
          <EarningsPagination
            label="Payouts"
            pagination={query.data.pagination}
            isFetching={query.isFetching}
            onPageChange={setPage}
          />
        </>
      )}
    </EarningsPanel>
  );
}
