"use client";

import type { ReactElement } from "react";

import { Badge } from "@/ui";
import { EarningsDate } from "@/features/earnings/components/earnings-details/EarningsDetails";
import { EarningsPanel } from "@/features/earnings/components/earnings-panel/EarningsPanel";
import { useEarningsSummary } from "@/features/earnings/hooks/use-earnings";

const earnedBuckets = [
  {
    key: "pending",
    label: "Pending",
    description: "Eligible for accounting; readiness and payout checks may still delay payment."
  },
  {
    key: "inPayout",
    label: "In payout",
    description: "Reserved for a payout attempt. Not paid, even when submitted."
  },
  {
    key: "paid",
    label: "Paid",
    description: "Confirmed provider payouts with matched reconciliation."
  }
] as const;

const excludedBuckets = [
  {
    key: "unresolved",
    label: "Unresolved",
    description: "Settlement is uncertain; a failed attempt does not prove no charge."
  },
  {
    key: "unverified",
    label: "Unverified",
    description: "Reconciliation, state, or payout linkage is not verified."
  },
  {
    key: "notPayable",
    label: "Not payable",
    description: "Not currently eligible; some requests may progress later."
  }
] as const;

export function EarningsSummary({ ownerId }: { ownerId: string }): ReactElement {
  const query = useEarningsSummary(ownerId);
  const summary = query.data;
  return (
    <EarningsPanel
      id="earnings-summary"
      title="Earnings summary"
      description="Provider amounts in USDC, excluding fees. Based on stored reconciliation decisions."
      isPending={query.isPending}
      isFetching={query.isFetching}
      error={query.error}
      onRefresh={() => void query.refetch()}
      loading={
        <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
          <div className="grid gap-4 lg:grid-cols-3">
            {earnedBuckets.map(({ key }) => (
              <div key={key} className="h-44 rounded-lg bg-muted" />
            ))}
          </div>
          <div className="h-72 rounded-lg bg-muted sm:h-40" />
          <div className="h-40 rounded-lg bg-muted" />
        </div>
      }
    >
      {summary && (
        <div className="space-y-6">
          <dl className="grid gap-4 lg:grid-cols-3">
            {earnedBuckets.map(({ key, label, description }) => (
              <div key={key} className="min-w-0 space-y-2 rounded-lg border p-4">
                <dt className="text-sm font-medium">{label}</dt>
                <dd className="space-y-2">
                  <p className="font-mono text-xl font-semibold break-all tabular-nums">
                    {summary[key].amount} <span className="text-sm">USDC</span>
                  </p>
                  <p className="text-sm">{summary[key].requestCount} requests</p>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </dd>
              </div>
            ))}
          </dl>
          {[...earnedBuckets, ...excludedBuckets].every(
            ({ key }) => summary[key].requestCount === 0
          ) && <p className="text-sm text-muted-foreground">No request earnings recorded yet.</p>}
          <section aria-labelledby="excluded-earnings" className="space-y-3">
            <h3 id="excluded-earnings" className="font-medium">
              Not included in earned balances
            </h3>
            <p className="text-sm text-muted-foreground">
              These request counts are separate from pending, in payout, and paid. They are not
              earned income or payable debt.
            </p>
            <dl className="grid gap-4 sm:grid-cols-3">
              {excludedBuckets.map(({ key, label, description }) => (
                <div key={key}>
                  <dt className="text-sm font-medium">{label}</dt>
                  <dd className="space-y-1 text-sm">
                    <p>{summary[key].requestCount} requests</p>
                    <p className="text-muted-foreground">{description}</p>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section
            aria-labelledby="payout-schedule"
            className="space-y-2 rounded-lg bg-muted/50 p-4 text-sm"
          >
            <h3 id="payout-schedule" className="flex flex-wrap items-center gap-2 font-medium">
              Payout configuration
              <Badge variant="outline">{summary.payoutsEnabled ? "Enabled" : "Disabled"}</Badge>
            </h3>
            <p>
              {summary.payoutsEnabled
                ? "Payouts are enabled in configuration, not guaranteed to run."
                : "Payout execution is disabled in configuration. Balances remain visible."}
            </p>
            <p>Configured interval: {summary.payoutIntervalMs} ms</p>
            <p>
              {summary.nextScheduledAt === null ? (
                "Next run: unknown. No execution time is reported."
              ) : (
                <>
                  Reported next run: <EarningsDate value={summary.nextScheduledAt} />
                </>
              )}
            </p>
            <p className="text-muted-foreground">
              Configuration does not indicate worker health or promise a payment time.
            </p>
          </section>
        </div>
      )}
    </EarningsPanel>
  );
}
