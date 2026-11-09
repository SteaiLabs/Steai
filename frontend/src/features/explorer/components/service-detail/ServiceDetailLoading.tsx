export function ServiceDetailLoading() {
  return (
    <div role="status" aria-label="Loading service details" className="space-y-8">
      <span className="sr-only">Loading service details…</span>
      <div aria-hidden="true" className="h-36 animate-pulse rounded-xl bg-muted" />
      <div aria-hidden="true" className="h-64 animate-pulse rounded-xl bg-muted" />
      <div aria-hidden="true" className="h-96 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
