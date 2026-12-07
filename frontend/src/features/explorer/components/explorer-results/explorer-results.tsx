"use client";

import { StarGlyph } from "@/components/shared";
import { Button } from "@/ui";
import { ExplorerLoading } from "@/features/explorer/components/explorer-loading/explorer-loading";
import { ServiceCard } from "@/features/explorer/components/service-card/service-card";
import { useExplorerServices } from "@/features/explorer/hooks/use-explorer";
import {
  EXPLORER_MAX_PAGE,
  type ExplorerListInput
} from "@/features/explorer/schemas/explorer.schema";

type Props = {
  input: ExplorerListInput;
  disabled: boolean;
  onPage: (page: number) => void;
  onClear: () => void;
};

export function ExplorerResults({ input, disabled, onPage, onClear }: Props) {
  const services = useExplorerServices(input);
  if (services.isPending) return <ExplorerLoading />;
  if (services.isError) {
    return (
      <section role="alert" className="rounded-2xl border bg-card p-6">
        <h2 className="font-semibold">Could not load services</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The catalog is temporarily unavailable. Please try again.
        </p>
        <Button
          className="mt-4"
          variant="outline"
          disabled={services.isFetching}
          onClick={() => void services.refetch()}
        >
          {services.isFetching ? "Retrying…" : "Retry services"}
        </Button>
      </section>
    );
  }

  const { data, pagination } = services.data;
  const filtered = Boolean(input.q || input.category);
  const totalPages = Math.min(pagination.totalPages, EXPLORER_MAX_PAGE);
  const outOfRange = input.page > Math.max(1, totalPages);

  return (
    <section
      aria-label="Service results"
      aria-busy={services.isFetching || disabled}
      className="space-y-5"
    >
      <p role="status" className="text-sm text-muted-foreground">
        {pagination.totalRecords.toLocaleString("en-US")}{" "}
        {pagination.totalRecords === 1 ? "service" : "services"}
        {filtered ? " matching your filters" : " available"}
        {services.isFetching ? " · Updating…" : ""}
      </p>
      {data.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card p-12 text-center">
          <StarGlyph className="mx-auto mb-4 size-10" />
          <h2 className="font-semibold">
            {outOfRange
              ? "This page has no services"
              : filtered
                ? "No matching services"
                : "No services published yet"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {outOfRange
              ? "Return to the first page to see available results."
              : filtered
                ? "Try a different search or clear your filters."
                : "Check back soon for new services on Stellar testnet."}
          </p>
          {outOfRange ? (
            <Button
              className="mt-4"
              variant="outline"
              disabled={disabled}
              onClick={() => onPage(1)}
            >
              Go to first page
            </Button>
          ) : filtered ? (
            <Button className="mt-4" variant="outline" disabled={disabled} onClick={onClear}>
              Clear all filters
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((service) => (
            <li key={service.id} className="min-w-0">
              <ServiceCard service={service} />
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && !outOfRange && (
        <nav
          aria-label="Service pagination"
          className="flex flex-wrap items-center justify-between gap-3 border-t pt-6"
        >
          <Button
            variant="outline"
            disabled={disabled || input.page <= 1}
            onClick={() => onPage(input.page - 1)}
          >
            Previous
          </Button>
          <p className="text-sm text-muted-foreground" aria-current="page">
            Page {input.page} of {totalPages}
          </p>
          <Button
            variant="outline"
            disabled={disabled || input.page >= totalPages}
            onClick={() => onPage(input.page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </section>
  );
}
