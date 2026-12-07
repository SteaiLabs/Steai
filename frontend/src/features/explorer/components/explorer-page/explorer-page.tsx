import { Suspense } from "react";

import { Eyebrow, PageHeader } from "@/components/shared";
import { ExplorerCatalog } from "@/features/explorer/components/explorer-catalog/explorer-catalog";
import { ExplorerLoading } from "@/features/explorer/components/explorer-loading/explorer-loading";

export function ExplorerPage() {
  return (
    <section
      className="container mx-auto max-w-6xl space-y-10 px-4 py-12 md:py-16"
      aria-labelledby="explorer-title"
    >
      <div className="rounded-3xl border border-brand/15 bg-hero-glow p-6 sm:p-10">
        <PageHeader
          id="explorer-title"
          eyebrow={<Eyebrow />}
          title="Service Explorer"
          description="Discover paid APIs for your agent. Compare fee-inclusive prices and real activity from the last 30 days. No sign-in needed to browse."
        />
      </div>
      <Suspense fallback={<ExplorerLoading />}>
        <ExplorerCatalog />
      </Suspense>
    </section>
  );
}
