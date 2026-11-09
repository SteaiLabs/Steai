"use client";

import type { ReactElement } from "react";

import { useAuthStore } from "@/stores/auth.store";

import { PageHeader, StarGlyph } from "@/components/shared";
import { EarningsPayouts } from "@/features/earnings/components/earnings-payouts/EarningsPayouts";
import { EarningsRequests } from "@/features/earnings/components/earnings-requests/EarningsRequests";
import { EarningsSummary } from "@/features/earnings/components/earnings-summary/EarningsSummary";

export function EarningsPage(): ReactElement {
  const ownerId = useAuthStore((state) =>
    state.hasHydrated && !state.hasLoggedOut ? state.session?.userId : undefined
  );
  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-8">
      <PageHeader
        eyebrow="Provider portal · Stellar Testnet"
        title="Earnings"
        description="Review your provider balances, payout attempts, and request history."
      />
      {ownerId ? (
        <div key={ownerId} className="min-w-0 space-y-8">
          <EarningsSummary ownerId={ownerId} />
          <EarningsPayouts ownerId={ownerId} />
          <EarningsRequests ownerId={ownerId} />
        </div>
      ) : (
        <div className="flex min-h-56 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed bg-card bg-hero-glow p-8 text-center">
          <span className="rounded-2xl bg-secondary p-4">
            <StarGlyph className="size-8" />
          </span>
          <p role="status" className="text-sm text-muted-foreground">
            Sign in to view your earnings.
          </p>
        </div>
      )}
    </section>
  );
}
