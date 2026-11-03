"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import {
  useProviderDomains,
  useProviderServices
} from "@/features/provider/hooks/use-provider-services";
import { useAccountStatus } from "@/features/wallet/hooks/use-account-status";

export function ProviderReadinessCard() {
  const { data: user } = useCurrentUser();
  const wallet = useAccountStatus(user?.walletAddress ?? "");
  const domains = useProviderDomains();
  const services = useProviderServices();
  const status = (pending: boolean, error: boolean, ready: boolean) =>
    pending
      ? "Checking…"
      : error
        ? "Unavailable — open this step to retry"
        : ready
          ? "Ready"
          : "Action needed";
  const checks = [
    {
      title: "1. Connected wallet can receive USDC",
      href: routes.dashboard.wallet,
      value: status(wallet.isPending, wallet.isError, wallet.data?.canReceiveUsdc ?? false)
    },
    {
      title: "2. Verified provider domain",
      href: routes.dashboard.services + "#domains",
      value: status(
        domains.isPending,
        domains.isError,
        domains.data?.data.some((domain) => domain.status === 1) ?? false
      )
    },
    {
      title: "3. Published service",
      href: routes.dashboard.services + "#services",
      value: status(
        services.isPending,
        services.isError,
        services.data?.data.some((service) => service.status === 1) ?? false
      )
    }
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Demo readiness</CardTitle>
        <CardDescription>
          The connected wallet is checked here. Publishing checks each service’s actual payout
          wallet, which can be different.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3 lg:grid-cols-3">
          {checks.map((check) => (
            <li key={check.title} className="rounded-lg border p-3">
              <Link className="text-sm font-medium hover:underline" href={check.href}>
                {check.title}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">{check.value}</p>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
