"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";

import { PageHeader, StarGlyph } from "@/components/shared";
import { Button } from "@/ui";
import { ProviderServiceForm } from "@/features/provider/components/provider-service-form/provider-service-form";
import { useProviderService } from "@/features/provider/hooks/use-provider-services";

export function ProviderServiceEditPage({ id }: { id: string }) {
  const query = useProviderService(id);
  if (query.isPending)
    return (
      <section className="mx-auto max-w-4xl space-y-6">
        <p
          role="status"
          className="flex items-center gap-3 rounded-2xl border bg-card bg-hero-glow p-8 text-sm text-muted-foreground"
        >
          <StarGlyph className="size-6" />
          Loading service…
        </p>
        <div aria-hidden="true" className="space-y-6">
          <div className="h-80 rounded-2xl bg-secondary motion-safe:animate-pulse" />
          <div className="h-56 rounded-2xl bg-secondary motion-safe:animate-pulse" />
        </div>
      </section>
    );
  if (!query.data)
    return (
      <section className="mx-auto max-w-4xl space-y-6 rounded-2xl border bg-card bg-hero-glow p-6 sm:p-8">
        <StarGlyph className="size-8" />
        <PageHeader title="Unable to load service" />
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          {toAppError(query.error).message}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void query.refetch()}>Retry</Button>
          <Button asChild variant="outline">
            <Link href={routes.dashboard.services}>Back to services</Link>
          </Button>
        </div>
      </section>
    );
  return (
    <>
      {query.isRefetchError && (
        <div
          role="alert"
          className="mx-auto mb-6 flex max-w-4xl flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive"
        >
          Could not refresh the service. Your unsaved edits are preserved.
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Retry refresh
          </Button>
        </div>
      )}
      <ProviderServiceForm key={id} mode="edit" service={query.data} />
    </>
  );
}
