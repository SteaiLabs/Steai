"use client";

import type { ReactElement } from "react";

import { CircleCheck, ExternalLink, RefreshCw, WalletCards } from "lucide-react";

import { formatAddress } from "@/lib/format-address";
import { cn } from "@/lib/utils";

import { ExplorerLink, StarGlyph } from "@/components/shared";
import {
  Badge,
  Button,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/ui";
import type {
  StellarAccountStatus,
  StellarNetworkResponse
} from "@/features/wallet/schemas/wallet.schema";

type WalletAccountSummaryProps = Readonly<{
  account: StellarAccountStatus;
  address: string;
  network: StellarNetworkResponse;
  isRefreshing: boolean;
  onRefresh: () => void;
}>;

const getReadinessLabel = (account: StellarAccountStatus): string => {
  if (account.exists && account.canReceiveUsdc) {
    return "Ready";
  }

  if (!account.exists) {
    return "Account not funded";
  }

  if (!account.usdc.hasTrustline) {
    return "USDC trustline required";
  }

  return "USDC not ready";
};

export function WalletAccountSummary({
  account,
  address,
  network,
  isRefreshing,
  onRefresh
}: WalletAccountSummaryProps): ReactElement {
  const isReady = account.exists && account.canReceiveUsdc;

  return (
    <>
      <CardHeader className="border-b px-4 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <div className="shrink-0 rounded-2xl bg-brand-gradient p-3 text-primary-foreground shadow-sm">
            <WalletCards className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-2">
            <CardTitle className="text-lg tracking-tight">Wallet status</CardTitle>
            <CardDescription>
              {network.network === "TESTNET" ? "Stellar Testnet" : "Stellar Public Network"}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Refresh wallet status"
            onClick={onRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw
              className={cn(isRefreshing && "motion-safe:animate-spin")}
              aria-hidden="true"
            />
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-6 px-4 sm:px-6">
        <div className="flex flex-col gap-4 rounded-xl border border-border/70 bg-secondary/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-medium text-muted-foreground">Address</div>
            <code className="block text-sm leading-relaxed break-all">
              {formatAddress(address, 8)}
            </code>
          </div>
          <ExplorerLink
            type="account"
            id={address}
            className="shrink-0 self-start font-medium text-brand-link sm:self-center"
            aria-label="View account in Stellar Explorer"
          >
            <span className="inline-flex items-center gap-1.5">
              View account <ExternalLink className="size-3.5" aria-hidden="true" />
            </span>
          </ExplorerLink>
        </div>

        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-5 rounded-2xl border border-t-2 border-t-lavender bg-card p-5">
            <dt className="flex items-center justify-between gap-3 text-sm font-medium text-brand-link">
              XLM balance
              <StarGlyph className="size-5 fill-lavender" />
            </dt>
            <dd className="font-mono text-2xl font-semibold tracking-tight break-all tabular-nums sm:text-3xl">
              {account.xlm?.balance ?? "0"}{" "}
              <span className="text-sm font-medium tracking-normal text-muted-foreground">XLM</span>
            </dd>
          </div>
          <div className="min-w-0 space-y-5 rounded-2xl border border-t-2 border-t-star bg-star/5 p-5">
            <dt className="flex items-center justify-between gap-3 text-sm font-medium text-brand-link">
              USDC balance
              <StarGlyph className="size-5" />
            </dt>
            <dd className="font-mono text-2xl font-semibold tracking-tight break-all tabular-nums sm:text-3xl">
              {account.usdc.balance}{" "}
              <span className="text-sm font-medium tracking-normal text-muted-foreground">
                USDC
              </span>
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-secondary/30 p-4">
          <Badge
            variant={isReady ? "brand" : "star"}
            className="gap-1.5 px-3 py-1 text-sm whitespace-normal"
          >
            {isReady && <CircleCheck className="size-4" aria-hidden="true" />}
            {getReadinessLabel(account)}
          </Badge>
          <span className="text-sm text-muted-foreground">
            {account.usdc.hasTrustline ? "USDC trustline active" : "USDC trustline not configured"}
          </span>
        </div>
      </CardContent>
    </>
  );
}
