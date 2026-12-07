"use client";

import Link from "next/link";

import { Plus } from "lucide-react";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";

import { PageHeader, StarGlyph } from "@/components/shared";
import { Button } from "@/ui";
import { ProviderDomainsCard } from "@/features/provider/components/provider-domains-card/provider-domains-card";
import { ProviderReadinessCard } from "@/features/provider/components/provider-readiness-card/provider-readiness-card";
import { ProviderServiceCard } from "@/features/provider/components/provider-service-card/provider-service-card";
import { useProviderServices } from "@/features/provider/hooks/use-provider-services";

export function ProviderServicesPage() {
  const query = useProviderServices();
  return (
    <section className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Provider portal"
        title="Services"
        description="Verify your domain, configure a paid endpoint, and publish it."
        className="rounded-2xl border bg-card bg-hero-glow p-6 sm:p-8"
        actions={
          <Button asChild variant="star">
            <Link href={routes.dashboard.newService}>
              <Plus className="size-4" aria-hidden="true" />
              New service
            </Link>
          </Button>
        }
      />
      <ProviderReadinessCard />
      <ProviderDomainsCard />
      <section id="services" aria-labelledby="services-title" className="scroll-mt-20 space-y-4">
        <h2
          id="services-title"
          className="flex items-center gap-3 text-xl font-semibold tracking-tight"
        >
          <StarGlyph />
          Your services
        </h2>
        {query.isPending && (
          <p
            role="status"
            className="rounded-2xl border bg-card p-12 text-center text-sm text-muted-foreground"
          >
            Loading services…
          </p>
        )}
        {query.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive"
          >
            {toAppError(query.error).message}{" "}
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {query.isSuccess && query.data.data.length === 0 && (
          <div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed bg-card bg-hero-glow px-6 py-12 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-secondary">
              <StarGlyph className="size-7" />
            </span>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              No services yet. Verify a domain, then create your first draft.
            </p>
            <Button asChild variant="star">
              <Link href={routes.dashboard.newService}>Create your first service</Link>
            </Button>
          </div>
        )}
        <div className="grid items-start gap-6 xl:grid-cols-2">
          {query.data?.data.map((service) => (
            <ProviderServiceCard key={service.id} service={service} />
          ))}
        </div>
      </section>
    </section>
  );
}
