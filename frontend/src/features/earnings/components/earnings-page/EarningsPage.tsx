"use client";

import type { ReactElement } from "react";

import { useAuthStore } from "@/stores/auth.store";

import { EarningsPayouts } from "@/features/earnings/components/earnings-payouts/EarningsPayouts";
import { EarningsRequests } from "@/features/earnings/components/earnings-requests/EarningsRequests";
import { EarningsSummary } from "@/features/earnings/components/earnings-summary/EarningsSummary";

export function EarningsPage(): ReactElement {
  const ownerId = useAuthStore((state) =>
    state.hasHydrated && !state.hasLoggedOut ? state.session?.userId : undefined
  );
  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-primary">Provider portal · Stellar Testnet</p>
        <h1 className="text-3xl font-semibold tracking-tight">Earnings</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Review your provider balances, payout attempts, and request history.
        </p>
      </header>
      {ownerId ? (
        <div key={ownerId} className="min-w-0 space-y-6">
          <EarningsSummary ownerId={ownerId} />
          <EarningsPayouts ownerId={ownerId} />
          <EarningsRequests ownerId={ownerId} />
        </div>
      ) : (
        <p role="status">Sign in to view your earnings.</p>
      )}
    </section>
  );
}
