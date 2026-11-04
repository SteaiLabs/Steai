import type { ReactElement, ReactNode } from "react";

import { Button } from "@/ui";

export function EarningsPanel({
  id,
  title,
  description,
  isPending,
  isFetching,
  error,
  onRefresh,
  loading,
  children
}: {
  id: string;
  title: string;
  description: string;
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  onRefresh: () => void;
  loading?: ReactNode;
  children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id={id} className="text-xl font-semibold">
            {title}
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-label={`${error ? "Retry" : "Refresh"} ${title.toLowerCase()}`}
          disabled={isFetching}
          onClick={onRefresh}
        >
          {isFetching ? "Refreshing…" : error ? "Retry" : "Refresh"}
        </Button>
      </div>
      {isPending ? (
        <div role="status" className="min-h-48 space-y-3">
          <span className="sr-only">Loading {title.toLowerCase()}…</span>
          {loading ?? (
            <>
              <div aria-hidden="true" className="h-12 rounded bg-muted motion-safe:animate-pulse" />
              <div aria-hidden="true" className="h-28 rounded bg-muted motion-safe:animate-pulse" />
            </>
          )}
        </div>
      ) : error ? (
        <p role="alert" className="min-h-24 text-sm text-destructive">
          Unable to load {title.toLowerCase()}. {error.message}
        </p>
      ) : (
        <div aria-busy={isFetching}>{children}</div>
      )}
    </section>
  );
}
