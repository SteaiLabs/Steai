"use client";

import type { ReactElement } from "react";

import { PageHeader, StarGlyph } from "@/components/shared";
import { Card, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { WalletAccountSummary } from "@/features/wallet/components/wallet-account-summary/WalletAccountSummary";
import { WalletStatusActions } from "@/features/wallet/components/wallet-status-actions/WalletStatusActions";
import { useAccountStatus } from "@/features/wallet/hooks/use-account-status";
import { useStellarNetwork } from "@/features/wallet/hooks/use-stellar-network";

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function WalletStatusCard(): ReactElement | null {
  const userQuery = useCurrentUser();
  const networkQuery = useStellarNetwork();
  const address = userQuery.data?.walletAddress ?? "";
  const accountQuery = useAccountStatus(address);
  const isAccountPending = Boolean(address) && accountQuery.isPending;

  if (userQuery.isPending || networkQuery.isPending || isAccountPending) {
    return (
      <div className="mx-auto max-w-6xl space-y-8 motion-safe:animate-pulse" aria-hidden="true">
        <div className="h-24 max-w-md rounded-2xl bg-muted" />
        <div className="space-y-6 rounded-2xl border bg-card p-4 sm:p-6">
          <div className="h-16 rounded-xl bg-secondary" />
          <div className="h-24 rounded-xl bg-muted" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-36 rounded-2xl bg-secondary" />
            <div className="h-36 rounded-2xl bg-secondary" />
          </div>
          <div className="h-24 rounded-xl bg-muted" />
        </div>
      </div>
    );
  }

  const queryError = userQuery.error ?? networkQuery.error ?? accountQuery.error;

  if (queryError) {
    return (
      <Card className="mx-auto max-w-6xl border-destructive/20">
        <CardHeader className="gap-3">
          <StarGlyph className="size-8" />
          <CardTitle className="text-xl">Wallet</CardTitle>
          <CardDescription className="leading-relaxed text-destructive">
            {getErrorMessage(queryError)}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const user = userQuery.data;
  const network = networkQuery.data;
  const account = accountQuery.data;

  if (!user || !network || !account) {
    return null;
  }

  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-8">
      <PageHeader title="Wallet" description="Your Stellar account and USDC balance." />

      <Card className="bg-hero-glow">
        <WalletAccountSummary
          account={account}
          address={user.walletAddress}
          network={network}
          isRefreshing={accountQuery.isFetching}
          onRefresh={() => void accountQuery.refetch()}
        />
        <WalletStatusActions account={account} network={network} />
      </Card>
    </section>
  );
}
