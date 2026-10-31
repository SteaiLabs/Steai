import { z } from "zod";

import { OffsetPaginationSchema } from "@/schemas/common.schema";

export const ProviderServiceSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  category: z.string(),
  inputFormat: z.record(z.string(), z.unknown()),
  outputFormat: z.record(z.string(), z.unknown()),
  endpointUrl: z.string().url(),
  price: z.string(),
  fee: z.string(),
  totalPrice: z.string(),
  payoutWallet: z.string().min(1),
  timeoutMs: z.number().int(),
  status: z.number().int(),
  callUrl: z.string().url().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const ProviderServicesResponseSchema = z.object({
  data: z.array(ProviderServiceSchema),
  pagination: OffsetPaginationSchema
});

export type ProviderService = z.infer<typeof ProviderServiceSchema>;
export type ProviderServicesResponse = z.infer<typeof ProviderServicesResponseSchema>;

export const CreateProviderServiceSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  slug: z
    .string()
    .trim()
    .min(1, "Slug is required")
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
  endpointUrl: z.string().url("Enter a valid endpoint URL"),
  price: z.string().trim().min(1, "Price is required"),
  payoutWallet: z.string().trim().min(1, "Payout wallet is required")
});

export type CreateProviderService = z.infer<typeof CreateProviderServiceSchema>;
