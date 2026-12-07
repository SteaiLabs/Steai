"use client";

import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { routes } from "@/config/routes";
import { env } from "@/env";

import { Button } from "@/ui";
import { AgentSetup } from "@/features/explorer/components/agent-setup/agent-setup";
import { ServiceDetailLoading } from "@/features/explorer/components/service-detail/service-detail-loading";
import { ServiceOverview } from "@/features/explorer/components/service-detail/service-overview";
import { useService } from "@/features/explorer/hooks/use-service";

export function ServiceDetail({ slug }: { slug: string }) {
  const query = useService(slug);
  const gateway = env.NEXT_PUBLIC_API_URL;

  return (
    <section
      className="container mx-auto max-w-6xl space-y-8 px-4 py-12 md:py-16"
      aria-label="Service details"
    >
      <Link
        href={routes.services}
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-link hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to Service Explorer
      </Link>
      {query.isPending ? (
        <ServiceDetailLoading />
      ) : query.isError ? (
        <div role="alert" className="space-y-4 rounded-2xl border bg-card p-8">
          <h1 className="text-2xl font-semibold">
            {query.error.status === 404 ? "Service not found" : "Unable to load service"}
          </h1>
          <p className="text-muted-foreground">
            {query.error.status === 404
              ? "This service may no longer be published. Browse the explorer for available services."
              : "Service details are unavailable right now. Please try again."}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : (
        <>
          <ServiceOverview service={query.data} />
          <AgentSetup gateway={gateway} slug={query.data.slug} />
          <section
            aria-labelledby="discovery-title"
            className="space-y-4 rounded-2xl border bg-card p-6"
          >
            <h2 id="discovery-title" className="text-lg font-semibold">
              Machine-readable discovery
            </h2>
            <div className="flex flex-wrap gap-4 text-sm">
              <a
                className="inline-flex min-h-10 items-center rounded-lg border border-brand/20 bg-secondary px-4 py-2 font-medium text-brand-link hover:bg-accent"
                href={new URL("/v1/catalog/openapi.json", gateway).href}
              >
                OpenAPI catalog
              </a>
              <a
                className="inline-flex min-h-10 items-center rounded-lg border border-brand/20 bg-secondary px-4 py-2 font-medium text-brand-link hover:bg-accent"
                href={new URL("/discovery/resources", gateway).href}
              >
                x402 Bazaar resources
              </a>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
