"use client";

import { Button } from "@/ui";
import { useExplorerCategories } from "@/features/explorer/hooks/use-explorer";

type Props = {
  selected: string;
  disabled: boolean;
  onSelect: (category: string) => void;
};

export function ExplorerCategories({ selected, disabled, onSelect }: Props) {
  const categories = useExplorerCategories();
  const knownCategory = categories.data?.some(
    ({ category }) => category.toLowerCase() === selected.toLowerCase()
  );

  return (
    <fieldset className="min-w-0 space-y-3" disabled={disabled}>
      <legend className="text-sm font-medium">Category</legend>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={!selected ? "default" : "outline"}
          className="h-10 rounded-full px-4"
          aria-pressed={!selected}
          onClick={() => onSelect("")}
        >
          All categories
        </Button>
        {categories.data?.map(({ category, count }) => (
          <Button
            key={category}
            type="button"
            size="sm"
            variant={selected.toLowerCase() === category.toLowerCase() ? "default" : "outline"}
            aria-pressed={selected.toLowerCase() === category.toLowerCase()}
            className="h-auto min-h-10 max-w-full rounded-full px-4 py-2 whitespace-normal"
            onClick={() => onSelect(category)}
          >
            <span className="min-w-0 break-words">
              {category} ({count})
            </span>
          </Button>
        ))}
      </div>
      {selected && !knownCategory && (
        <p className="text-sm break-words text-muted-foreground">Selected category: {selected}</p>
      )}
      {categories.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading categories…
        </p>
      )}
      {categories.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <p>Categories are unavailable. You can still search services.</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={categories.isFetching}
            onClick={() => void categories.refetch()}
          >
            Retry categories
          </Button>
        </div>
      )}
    </fieldset>
  );
}
