"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { AppError } from "@/lib/app-error";

import { getCategories } from "@/features/explorer/api/get-categories.api";
import { getServices } from "@/features/explorer/api/get-services.api";
import { explorerKeys } from "@/features/explorer/api/query-keys";
import type {
  ExplorerCategories,
  ExplorerListInput,
  ExplorerServices
} from "@/features/explorer/schemas/explorer.schema";

export function useExplorerServices(
  input: ExplorerListInput
): UseQueryResult<ExplorerServices, AppError> {
  return useQuery({
    queryKey: explorerKeys.list(input),
    queryFn: ({ signal }) => getServices(input, signal),
    staleTime: 30_000
  });
}

export function useExplorerCategories(): UseQueryResult<ExplorerCategories, AppError> {
  return useQuery({
    queryKey: explorerKeys.categories(),
    queryFn: ({ signal }) => getCategories(signal),
    staleTime: 60_000
  });
}
