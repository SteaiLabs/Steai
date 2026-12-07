"use client";

import { Search } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button, Input, Label } from "@/ui";
import {
  EXPLORER_QUERY_MAX_LENGTH,
  ExplorerSearchSchema,
  type ExplorerSearch as SearchValues
} from "@/features/explorer/schemas/explorer.schema";

type Props = {
  query: string;
  disabled: boolean;
  onSearch: (query: string) => void;
};

export function ExplorerSearch({ query, disabled, onSearch }: Props) {
  const { register, handleSubmit, reset, formState } = useForm<SearchValues>({
    resolver: zodResolver(ExplorerSearchSchema),
    defaultValues: { q: query }
  });

  return (
    <form role="search" onSubmit={handleSubmit(({ q }) => onSearch(q))} className="space-y-2">
      <Label htmlFor="explorer-search">Search services</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          {...register("q")}
          id="explorer-search"
          type="search"
          placeholder="Search by name, description or category"
          maxLength={EXPLORER_QUERY_MAX_LENGTH}
          className="h-11 min-w-0 basis-full rounded-xl bg-background sm:flex-1 sm:basis-auto"
          aria-invalid={Boolean(formState.errors.q)}
          aria-describedby={formState.errors.q ? "explorer-search-error" : undefined}
        />
        <Button type="submit" className="h-11" disabled={disabled || formState.isSubmitting}>
          <Search className="size-4" aria-hidden="true" />
          Search
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11"
          disabled={disabled}
          onClick={() => {
            reset({ q: "" });
            onSearch("");
          }}
        >
          Clear search
        </Button>
      </div>
      {formState.errors.q && (
        <p id="explorer-search-error" role="alert" className="text-sm text-destructive">
          {formState.errors.q.message}
        </p>
      )}
    </form>
  );
}
