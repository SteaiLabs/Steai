import { Suspense } from "react";

import { ExplorerCatalog } from "@/features/explorer/components/explorer-catalog/ExplorerCatalog";
import { ExplorerLoading } from "@/features/explorer/components/explorer-loading/ExplorerLoading";

export function ExplorerPage() {
  return (
    <section
      className="container mx-auto max-w-5xl space-y-8 px-4 py-12 md:py-16"
      aria-labelledby="explorer-title"
    >
      <header className="space-y-4">
        <p className="inline-flex rounded-full border bg-muted px-3 py-1 text-xs font-medium tracking-wide">
          STELLAR TESTNET · USDC · x402
        </p>
        <h1 id="explorer-title" className="text-3xl font-semibold tracking-tight md:text-4xl">
          Service Explorer
        </h1>
        <p className="max-w-2xl text-pretty text-muted-foreground">
          Discover paid APIs for your agent. Compare fee-inclusive prices and real activity from the
          last 30 days. No sign-in needed to browse.
        </p>
      </header>
      <Suspense fallback={<ExplorerLoading />}>
        <ExplorerCatalog />
      </Suspense>
    </section>
  );
}
