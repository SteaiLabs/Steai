"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";

import { Button } from "@/ui";
import { ProviderServiceForm } from "@/features/provider/components/provider-service-form/ProviderServiceForm";
import { useProviderService } from "@/features/provider/hooks/use-provider-services";

export function ProviderServiceEditPage({ id }: { id: string }) {
  const query = useProviderService(id);
  if (query.isPending)
    return (
      <p role="status" className="p-8 text-muted-foreground">
        Loading service…
      </p>
    );
  if (!query.data)
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">Unable to load service</h1>
        <p role="alert" className="text-sm text-destructive">
          {toAppError(query.error).message}
        </p>
        <div className="flex gap-3">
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
          className="mx-auto mb-4 max-w-4xl rounded-lg border p-4 text-sm text-destructive"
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
