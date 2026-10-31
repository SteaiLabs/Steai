import { z } from "zod";

import { OffsetPaginationSchema } from "@/schemas/common.schema";

export const ProviderDomainSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  host: z.string().min(1),
  verificationUrl: z.string().url(),
  verificationContent: z.string().min(1),
  status: z.number().int(),
  verifiedAt: z.string().datetime().nullable().optional(),
  lastCheckedAt: z.string().datetime().nullable().optional(),
  lastError: z.string().nullable().optional()
});

export const ProviderDomainsResponseSchema = z.object({
  data: z.array(ProviderDomainSchema),
  pagination: OffsetPaginationSchema
});

export type ProviderDomain = z.infer<typeof ProviderDomainSchema>;
