import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { AppError } from "@/lib/app-error";

import { getService } from "@/features/explorer/api/get-service.api";
import { explorerKeys } from "@/features/explorer/api/query-keys";
import type { ExplorerService } from "@/features/explorer/schemas/explorer.schema";

export function useService(slug: string): UseQueryResult<ExplorerService, AppError> {
  return useQuery({
    queryKey: explorerKeys.detail(slug),
    queryFn: ({ signal }) => getService(slug, signal),
    retry: (count, error) => error.status !== 404 && count < 1
  });
}
