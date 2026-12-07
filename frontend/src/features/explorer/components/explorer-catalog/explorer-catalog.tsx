"use client";

import { Button } from "@/ui";
import { ExplorerCategories } from "@/features/explorer/components/explorer-categories/explorer-categories";
import { ExplorerResults } from "@/features/explorer/components/explorer-results/explorer-results";
import { ExplorerSearch } from "@/features/explorer/components/explorer-search/explorer-search";
import { useExplorerFilters } from "@/features/explorer/hooks/use-explorer-filters";

export function ExplorerCatalog() {
  const { input, isNavigating, setSearch, setCategory, setPage, clear } = useExplorerFilters();

  return (
    <div className="space-y-8">
      <div className="space-y-6 rounded-2xl border bg-card p-5 shadow-sm shadow-brand/5 sm:p-6">
        <ExplorerSearch
          key={input.q}
          query={input.q}
          disabled={isNavigating}
          onSearch={setSearch}
        />
        <ExplorerCategories
          selected={input.category}
          disabled={isNavigating}
          onSelect={setCategory}
        />
        {(input.q || input.category) && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 text-sm break-words text-muted-foreground">
              {input.q && <>Search: “{input.q}”</>}
              {input.q && input.category && " · "}
              {input.category && <>Category: {input.category}</>}
            </p>
            <Button type="button" size="sm" variant="ghost" disabled={isNavigating} onClick={clear}>
              Clear all filters
            </Button>
          </div>
        )}
      </div>
      <ExplorerResults input={input} disabled={isNavigating} onPage={setPage} onClear={clear} />
    </div>
  );
}
