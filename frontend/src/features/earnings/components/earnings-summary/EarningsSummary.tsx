"use client";

import type { ReactElement } from "react";

import { cn } from "@/lib/utils";

import { StarGlyph } from "@/components/shared";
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
              <div key={key} className="h-56 rounded-2xl bg-secondary" />
            ))}
          </div>
          <div className="h-[32rem] rounded-2xl bg-muted sm:h-64" />
          <div className="h-56 rounded-2xl bg-muted" />
        </div>
      }
    >
      {summary && (
        <div className="space-y-6">
          <dl className="grid gap-4 lg:grid-cols-3">
            {earnedBuckets.map(({ key, label, description }) => (
              <div
                key={key}
                className={cn(
                  "min-w-0 space-y-4 rounded-2xl border border-t-2 p-5",
                  key === "paid" ? "border-t-star bg-star/5" : "border-t-lavender bg-secondary/35"
                )}
              >
                <dt className="flex items-center justify-between gap-3 text-sm font-semibold text-brand-link">
                  {label}
                  <StarGlyph className={cn("size-5", key !== "paid" && "fill-lavender")} />
                </dt>
                <dd className="space-y-3">
                  <p className="font-mono text-2xl font-semibold tracking-tight break-all tabular-nums">
                    {summary[key].amount}{" "}
                    <span className="text-xs font-medium tracking-normal text-muted-foreground">
                      USDC
                    </span>
                  </p>
                  <p className="text-sm font-medium tabular-nums">
                    {summary[key].requestCount} requests
                  </p>
                  <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
                </dd>
              </div>
            ))}
          </dl>
          {[...earnedBuckets, ...excludedBuckets].every(
            ({ key }) => summary[key].requestCount === 0
          ) && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-hero-glow p-6 text-center">
              <StarGlyph className="size-7" />
              <p className="text-sm text-muted-foreground">No request earnings recorded yet.</p>
            </div>
          )}
          <section
            aria-labelledby="excluded-earnings"
            className="space-y-4 rounded-2xl border bg-muted/40 p-4 sm:p-5"
          >
            <h3 id="excluded-earnings" className="font-semibold">
              Not included in earned balances
            </h3>
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              These request counts are separate from pending, in payout, and paid. They are not
              earned income or payable debt.
            </p>
            <dl className="grid gap-4 sm:grid-cols-3">
              {excludedBuckets.map(({ key, label, description }) => (
                <div
                  key={key}
                  className="min-w-0 space-y-3 rounded-xl border border-border/70 bg-card p-4"
                >
                  <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
                  <dd className="space-y-2 text-sm">
                    <p className="text-lg font-semibold tabular-nums">
                      {summary[key].requestCount} requests
                    </p>
                    <p className="leading-relaxed text-muted-foreground">{description}</p>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section
            aria-labelledby="payout-schedule"
            className="space-y-3 rounded-2xl border border-l-4 border-l-lavender bg-secondary/35 p-4 text-sm leading-relaxed sm:p-5"
          >
            <h3 id="payout-schedule" className="flex flex-wrap items-center gap-3 font-semibold">
              Payout configuration
              <Badge variant={summary.payoutsEnabled ? "brand" : "outline"}>
                {summary.payoutsEnabled ? "Enabled" : "Disabled"}
              </Badge>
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
