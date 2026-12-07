export function ServiceDetailLoading() {
  return (
    <div role="status" aria-label="Loading service details" className="space-y-8">
      <span className="sr-only">Loading service details…</span>
      <div
        aria-hidden="true"
        className="h-56 rounded-3xl border bg-muted motion-safe:animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-80 rounded-2xl border bg-muted motion-safe:animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-96 rounded-2xl border bg-muted motion-safe:animate-pulse"
      />
    </div>
  );
}
