import { z } from "zod";

import { OffsetPaginationSchema } from "@/schemas/common.schema";

export const EXPLORER_PAGE_SIZE = 12;
export const EXPLORER_MAX_PAGE = 1_000_000;
export const EXPLORER_QUERY_MAX_LENGTH = 200;
export const EXPLORER_CATEGORY_MAX_LENGTH = 50;

export const ExplorerSearchSchema = z.object({
  q: z.string().trim().max(EXPLORER_QUERY_MAX_LENGTH)
});

export const ExplorerListInputSchema = ExplorerSearchSchema.extend({
  category: z.string().trim().max(EXPLORER_CATEGORY_MAX_LENGTH),
  page: z.number().int().min(1).max(EXPLORER_MAX_PAGE),
  limit: z.number().int().min(1).max(100)
});

const AmountSchema = z.string().regex(/^\d+(\.\d{1,7})?$/);
const DateSchema = z.iso.datetime({ offset: true });

export const ExplorerServiceSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  inputFormat: z.record(z.string(), z.unknown()),
  outputFormat: z.record(z.string(), z.unknown()),
  price: AmountSchema,
  fee: AmountSchema,
  totalPrice: AmountSchema,
  callUrl: z.url(),
  network: z.literal("stellar:testnet"),
  asset: z.literal("USDC"),
  updatedAt: DateSchema,
  stats: z.object({
    successfulCalls30d: z.number().int().nonnegative(),
    successRate30d: z.number().min(0).max(100).nullable(),
    lastSuccessAt: DateSchema.nullable()
  })
});

export const ExplorerServicesSchema = z.object({
  data: z.array(ExplorerServiceSchema),
  pagination: OffsetPaginationSchema.omit({ nextPage: true, previousPage: true })
});

export const ExplorerCategoriesSchema = z.array(
  z.object({ category: z.string(), count: z.number().int().nonnegative() })
);

export type ExplorerSearch = z.infer<typeof ExplorerSearchSchema>;
export type ExplorerListInput = z.infer<typeof ExplorerListInputSchema>;
export type ExplorerService = z.infer<typeof ExplorerServiceSchema>;
export type ExplorerServices = z.infer<typeof ExplorerServicesSchema>;
export type ExplorerCategories = z.infer<typeof ExplorerCategoriesSchema>;
