"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { InfoTip, StarGlyph } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import {
  useProviderDomains,
  useProviderServices
} from "@/features/provider/hooks/use-provider-services";
import { useAccountStatus } from "@/features/wallet/hooks/use-stellar-account";

export function ProviderReadinessCard() {
  const user = useCurrentUser();
  const walletAddress = user.data?.walletAddress ?? "";
  const wallet = useAccountStatus(walletAddress);
  const domains = useProviderDomains();
  const services = useProviderServices();
  const verifiedDomains = domains.data?.data.filter((domain) => domain.status === 1).length ?? 0;
  const activeServices = services.data?.data.filter((service) => service.status === 1).length ?? 0;
  const status = (pending: boolean, error: boolean, value: string) =>
    error ? "Unavailable — open this step to retry" : pending ? "Checking…" : value;
  const checks = [
    {
      title: "1. Wallet ready",
      href: routes.dashboard.wallet,
      value: status(
        user.isPending || (Boolean(walletAddress) && wallet.isPending),
        user.isError || (Boolean(walletAddress) && wallet.isError),
        walletAddress && wallet.data?.canReceiveUsdc
          ? "Connected wallet can receive USDC"
          : "Action needed — prepare your connected wallet"
      ),
      info: "Applies to your connected wallet only. Custom payout wallets must also be ready."
    },
    {
      title: "2. Domain verified",
      href: routes.dashboard.services + "#domains",
      value: status(
        domains.isPending,
        domains.isError,
        `${verifiedDomains} of ${domains.data?.data.length ?? 0} loaded domains verified`
      ),
      info: "Verify at least one domain for your service endpoint."
    },
    {
      title: "3. Service published",
      href: routes.dashboard.services + "#services",
      value: status(
        services.isPending,
        services.isError,
        `${activeServices} of ${services.data?.data.length ?? 0} loaded services active`
      ),
      info: "Publish at least one service to appear in the Explorer."
    },
    {
      title: "4. Earnings",
      href: routes.dashboard.earnings,
      value: status(
        services.isPending,
        services.isError,
        activeServices > 0 ? "Available to review" : "Available once a service is published"
      ),
      info: "Review balances and payouts. Publishing does not mean a payout is complete."
    }
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-3 text-lg tracking-tight">
            <StarGlyph />
            Setup checklist
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {checks.map((check) => (
            <li
              key={check.title}
              className="min-w-0 space-y-2 rounded-xl border border-t-2 border-t-lavender bg-secondary/30 p-4 transition-colors hover:bg-secondary/60"
            >
              <div className="flex items-center gap-1.5">
                <Link
                  className="text-sm font-semibold text-brand-link underline-offset-4 hover:underline"
                  href={check.href}
                  aria-label={check.title}
                >
                  {check.title}
                </Link>
                <InfoTip label={check.title}>{check.info}</InfoTip>
              </div>
              <p className="text-sm leading-relaxed font-medium" role="status">
                {check.value}
              </p>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
