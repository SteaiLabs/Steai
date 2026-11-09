import type { ExplorerListInput } from "@/features/explorer/schemas/explorer.schema";

export const explorerKeys = {
  all: ["explorer"] as const,
  lists: () => [...explorerKeys.all, "list"] as const,
  list: (filters: ExplorerListInput) => [...explorerKeys.lists(), filters] as const,
  details: () => [...explorerKeys.all, "detail"] as const,
  detail: (slug: string) => [...explorerKeys.details(), slug] as const,
  categories: () => [...explorerKeys.all, "categories"] as const
};
