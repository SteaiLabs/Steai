import { Card, CardContent, CardHeader } from "@/ui";

const placeholders = ["first", "second", "third", "fourth", "fifth", "sixth"] as const;

export function ExplorerLoading() {
  return (
    <div role="status" aria-label="Loading services" className="space-y-4">
      <p className="text-sm text-muted-foreground">Loading services…</p>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        {placeholders.map((key) => (
          <Card key={key} className="min-h-96 min-w-0 motion-safe:animate-pulse">
            <CardHeader className="space-y-3">
              <div className="h-5 w-20 rounded bg-muted" />
              <div className="h-6 w-3/4 rounded bg-muted" />
              <div className="h-15 rounded bg-muted" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-10 w-2/3 rounded bg-muted" />
              <div className="h-20 rounded-xl bg-muted" />
              <div className="h-8 w-3/4 rounded bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
