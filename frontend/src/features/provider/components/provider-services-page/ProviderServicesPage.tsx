"use client";

import Link from "next/link";

import { Plus } from "lucide-react";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";

import { Button } from "@/ui";
import { ProviderDomainsCard } from "@/features/provider/components/provider-domains-card/ProviderDomainsCard";
import { ProviderReadinessCard } from "@/features/provider/components/provider-readiness-card/ProviderReadinessCard";
import { ProviderServiceCard } from "@/features/provider/components/provider-service-card/ProviderServiceCard";
import { useProviderServices } from "@/features/provider/hooks/use-provider-services";

export function ProviderServicesPage() {
  const query = useProviderServices();
  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-sm font-medium text-primary">Provider portal</p>
          <h1 className="text-3xl font-semibold tracking-tight">Services</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Verify your domain, configure a paid endpoint, and publish it for testnet calls.
          </p>
        </div>
        <Button asChild>
          <Link href={routes.dashboard.newService}>
            <Plus className="size-4" aria-hidden="true" />
            New service
          </Link>
        </Button>
      </div>
      <ProviderReadinessCard />
      <ProviderDomainsCard />
      <section id="services" aria-labelledby="services-title" className="scroll-mt-20 space-y-4">
        <h2 id="services-title" className="text-xl font-semibold">
          Your services
        </h2>
        {query.isPending && (
          <p role="status" className="p-8 text-center text-sm text-muted-foreground">
            Loading services…
          </p>
        )}
        {query.isError && (
          <div role="alert" className="rounded-lg border p-4 text-sm text-destructive">
            {toAppError(query.error).message}{" "}
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {query.isSuccess && query.data.data.length === 0 && (
          <div className="space-y-3 rounded-lg border border-dashed p-8 text-center">
            <p className="text-sm text-muted-foreground">
              No services yet. Verify a domain, then create your first draft.
            </p>
            <Button asChild variant="outline">
              <Link href={routes.dashboard.newService}>Create your first service</Link>
            </Button>
          </div>
        )}
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {query.data?.data.map((service) => (
            <ProviderServiceCard key={service.id} service={service} />
          ))}
        </div>
      </section>
    </section>
  );
}
