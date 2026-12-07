import type { ReactElement, ReactNode } from "react";

import { RefreshCw } from "lucide-react";

import { cn } from "@/lib/utils";

import { InfoTip } from "@/components/shared";
import { Button } from "@/ui";

export function EarningsPanel({
  id,
  title,
  info,
  isPending,
  isFetching,
  error,
  onRefresh,
  loading,
  children
}: {
  id: string;
  title: string;
  info?: ReactNode;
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
      className="min-w-0 space-y-6 rounded-2xl border border-border/80 bg-card p-4 shadow-sm shadow-brand-deep/5 sm:p-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <h2 id={id} className="text-xl font-semibold tracking-tight">
            {title}
          </h2>
          {info && <InfoTip label={title}>{info}</InfoTip>}
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          aria-label={`${error ? "Retry" : "Refresh"} ${title.toLowerCase()}`}
          disabled={isFetching}
          onClick={onRefresh}
        >
          <RefreshCw
            className={cn("size-3.5", isFetching && "motion-safe:animate-spin")}
            aria-hidden="true"
          />
          {isFetching ? "Refreshing…" : error ? "Retry" : "Refresh"}
        </Button>
      </header>
      {isPending ? (
        <div role="status" className="min-h-48 space-y-3">
          <span className="sr-only">Loading {title.toLowerCase()}…</span>
          {loading ?? (
            <>
              <div
                aria-hidden="true"
                className="h-12 rounded-xl bg-secondary motion-safe:animate-pulse"
              />
              <div
                aria-hidden="true"
                className="h-28 rounded-xl bg-muted motion-safe:animate-pulse"
              />
            </>
          )}
        </div>
      ) : error ? (
        <p
          role="alert"
          className="min-h-24 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm leading-relaxed text-destructive"
        >
          Unable to load {title.toLowerCase()}. {error.message}
        </p>
      ) : (
        <div aria-busy={isFetching}>{children}</div>
      )}
    </section>
  );
}
