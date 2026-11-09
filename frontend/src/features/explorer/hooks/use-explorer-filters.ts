"use client";

import { useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { routes } from "@/config/routes";

import {
  EXPLORER_CATEGORY_MAX_LENGTH,
  EXPLORER_MAX_PAGE,
  EXPLORER_PAGE_SIZE,
  EXPLORER_QUERY_MAX_LENGTH,
  type ExplorerListInput
} from "@/features/explorer/schemas/explorer.schema";

type ExplorerFilters = {
  input: ExplorerListInput;
  isNavigating: boolean;
  setSearch: (q: string) => void;
  setCategory: (category: string) => void;
  setPage: (page: number) => void;
  clear: () => void;
};

export function useExplorerFilters(): ExplorerFilters {
  const params = useSearchParams();
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const rawPage = params.get("page") ?? "1";
  const page = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const input: ExplorerListInput = {
    q: (params.get("q") ?? "").trim().slice(0, EXPLORER_QUERY_MAX_LENGTH),
    category: (params.get("category") ?? "").trim().slice(0, EXPLORER_CATEGORY_MAX_LENGTH),
    page: Number.isSafeInteger(page) && page >= 1 ? Math.min(page, EXPLORER_MAX_PAGE) : 1,
    limit: EXPLORER_PAGE_SIZE
  };

  function navigate(next: ExplorerListInput): void {
    const search = new URLSearchParams();
    if (next.q) search.set("q", next.q);
    if (next.category) search.set("category", next.category);
    if (next.page > 1) search.set("page", String(next.page));
    const query = search.toString();
    startTransition(() => {
      router.push(routes.services + (query ? `?${query}` : ""), { scroll: false });
    });
  }

  return {
    input,
    isNavigating,
    setSearch: (q) => navigate({ ...input, q: q.trim(), page: 1 }),
    setCategory: (category) => navigate({ ...input, category, page: 1 }),
    setPage: (nextPage) =>
      navigate({ ...input, page: Math.max(1, Math.min(nextPage, EXPLORER_MAX_PAGE)) }),
    clear: () => navigate({ ...input, q: "", category: "", page: 1 })
  };
}
