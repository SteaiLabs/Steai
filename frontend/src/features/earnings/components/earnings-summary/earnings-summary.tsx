"use client";

import type { ReactElement } from "react";

import { formatDuration } from "@/lib/format-duration";
import { cn } from "@/lib/utils";

import { InfoTip, StarGlyph } from "@/components/shared";
import { Badge } from "@/ui";
import { EarningsDate } from "@/features/earnings/components/earnings-details/earnings-details";
import { EarningsPanel } from "@/features/earnings/components/earnings-panel/earnings-panel";
import { useEarningsSummary } from "@/features/earnings/hooks/use-earnings";

const earnedBuckets = [
  {
    key: "pending",
    label: "Pending",
    info: "Eligible for accounting; readiness and payout checks may still delay payment."
  },
  {
    key: "inPayout",
    label: "In payout",
    info: "Reserved for a payout attempt. Not paid, even when submitted."
  },
  {
    key: "paid",
    label: "Paid",
    info: "Confirmed provider payouts with matched reconciliation."
  }
] as const;

const excludedBuckets = [
  {
    key: "unresolved",
    label: "Unresolved",
    info: "Settlement is uncertain; a failed attempt does not prove no charge."
  },
  {
    key: "unverified",
    label: "Unverified",
    info: "Reconciliation, state, or payout linkage is not verified."
  },
  {
    key: "notPayable",
    label: "Not payable",
    info: "Not currently eligible; some requests may progress later."
  }
] as const;

export function EarningsSummary({ ownerId }: { ownerId: string }): ReactElement {
  const query = useEarningsSummary(ownerId);
  const summary = query.data;
  return (
    <EarningsPanel
      id="earnings-summary"
      title="Earnings summary"
      info="Provider amounts in USDC, excluding fees, based on stored reconciliation decisions."
      isPending={query.isPending}
      isFetching={query.isFetching}
      error={query.error}
      onRefresh={() => void query.refetch()}
      loading={
        <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
          <div className="grid gap-4 lg:grid-cols-3">
            {earnedBuckets.map(({ key }) => (
              <div key={key} className="h-36 rounded-2xl bg-secondary" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-muted sm:h-36" />
          <div className="h-14 rounded-2xl bg-muted" />
        </div>
      }
    >
      {summary && (
        <div className="space-y-6">
          <dl className="grid gap-4 lg:grid-cols-3">
            {earnedBuckets.map(({ key, label, info }) => (
              <div
                key={key}
                className={cn(
                  "min-w-0 space-y-3 rounded-2xl border border-t-2 p-5",
                  key === "paid" ? "border-t-star bg-star/5" : "border-t-lavender bg-secondary/35"
                )}
              >
                <dt className="flex items-center justify-between gap-3 text-sm font-semibold text-brand-link">
                  <span className="inline-flex items-center gap-1">
                    {label}
                    <InfoTip label={label}>{info}</InfoTip>
                  </span>
                  <StarGlyph className={cn("size-5", key !== "paid" && "fill-lavender")} />
                </dt>
                <dd className="space-y-1.5">
                  <p className="font-mono text-2xl font-semibold tracking-tight break-all tabular-nums">
                    {summary[key].amount}{" "}
                    <span className="text-xs font-medium tracking-normal text-muted-foreground">
                      USDC
                    </span>
                  </p>
                  <p className="text-sm font-medium text-muted-foreground tabular-nums">
                    {summary[key].requestCount} requests
                  </p>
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
            <div className="flex items-center gap-1.5">
              <h3 id="excluded-earnings" className="font-semibold">
                Not included in earned balances
              </h3>
              <InfoTip label="Not included in earned balances">
                Separate from Pending, In payout and Paid. Not earned income or payable debt.
              </InfoTip>
            </div>
            <dl className="grid gap-4 sm:grid-cols-3">
              {excludedBuckets.map(({ key, label, info }) => (
                <div
                  key={key}
                  className="min-w-0 space-y-2 rounded-xl border border-border/70 bg-card p-4"
                >
                  <dt className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
                    {label}
                    <InfoTip label={label}>{info}</InfoTip>
                  </dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {summary[key].requestCount} requests
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section
            aria-labelledby="payout-schedule"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-l-4 border-l-lavender bg-secondary/35 px-4 py-3.5 text-sm sm:px-5"
          >
            <div className="flex items-center gap-1.5">
              <h3 id="payout-schedule" className="font-semibold">
                Payout configuration
              </h3>
              <InfoTip label="Payout configuration">
                Configuration only. Doesn&apos;t indicate worker health or guarantee a payment time.
              </InfoTip>
            </div>
            <Badge variant={summary.payoutsEnabled ? "brand" : "outline"}>
              {summary.payoutsEnabled ? "Enabled" : "Disabled"}
            </Badge>
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
            <span className="text-muted-foreground">
              Every{" "}
              <span className="font-medium text-foreground">
                {formatDuration(summary.payoutIntervalMs)}
              </span>
            </span>
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
            <span className="text-muted-foreground">
              Next run:{" "}
              <span className="font-medium text-foreground">
                {summary.nextScheduledAt === null ? (
                  "unknown"
                ) : (
                  <EarningsDate value={summary.nextScheduledAt} />
                )}
              </span>
            </span>
          </section>
        </div>
      )}
    </EarningsPanel>
  );
}
