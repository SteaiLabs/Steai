"use client";

import { useState, type ReactElement } from "react";

import { EarningsPagination } from "@/features/earnings/components/earnings-pagination/EarningsPagination";
import { EarningsPanel } from "@/features/earnings/components/earnings-panel/EarningsPanel";
import { PayoutTable } from "@/features/earnings/components/earnings-payouts/PayoutTable";
import { useEarningsPayouts } from "@/features/earnings/hooks/use-earnings";

export function EarningsPayouts({ ownerId }: { ownerId: string }): ReactElement {
  const [page, setPage] = useState(1);
  const query = useEarningsPayouts(ownerId, { page, limit: 10, order: "DESC" });
  return (
    <EarningsPanel
      id="earnings-payouts"
      title="Payout history"
      description="One row per provider payout attempt. Pending, failed, and retried amounts must not be added together as paid income."
      isPending={query.isPending}
      isFetching={query.isFetching}
      error={query.error}
      onRefresh={() => void query.refetch()}
    >
      {query.data && (
        <>
          {query.data.data.length === 0 ? (
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              {query.data.pagination.totalRecords === 0
                ? "No payouts recorded yet."
                : "No payouts on this page. Use Previous to return to earlier pages."}
            </p>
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
