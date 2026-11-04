import { z } from "zod";

import { OffsetPaginationSchema, orderValues } from "@/schemas/common.schema";

const AmountSchema = z.string().regex(/^\d+\.\d{7}$/);
const DateSchema = z.iso.datetime({ offset: true });
const BucketSchema = z.object({
  amount: AmountSchema,
  requestCount: z.number().int().nonnegative()
});

export const EarningsSummarySchema = z.object({
  pending: BucketSchema,
  inPayout: BucketSchema,
  paid: BucketSchema,
  unresolved: BucketSchema,
  unverified: BucketSchema,
  notPayable: BucketSchema,
  payoutsEnabled: z.boolean(),
  payoutIntervalMs: z.number(),
  nextScheduledAt: DateSchema.nullable()
});

export const EarningsListInputSchema = z.object({
  page: z.number().int().min(1).max(90071992547409),
  limit: z.number().int().min(1).max(100),
  order: z.enum(orderValues)
});

const EarningsRequestSchema = z.object({
  id: z.uuid(),
  requestId: z.string(),
  serviceId: z.uuid(),
  serviceName: z.string().nullable(),
  providerAmount: AmountSchema,
  feeAmount: AmountSchema,
  totalAmount: AmountSchema,
  status: z.number().int(),
  reconciliationStatus: z.number().int(),
  earningsStatus: z.number().int(),
  payoutId: z.uuid().nullable(),
  txHash: z.string().nullable(),
  createdAt: DateSchema,
  settledAt: DateSchema.nullable()
});

const EarningsPayoutSchema = z.object({
  id: z.string(),
  batchId: z.string(),
  payoutWallet: z.string(),
  amount: AmountSchema,
  requestCount: z.number().int().nonnegative(),
  status: z.number().int(),
  createdAt: DateSchema,
  batch: z
    .object({
      status: z.number().int(),
      trigger: z.number().int(),
      network: z.string(),
      txHash: z.string().nullable(),
      reconciliationStatus: z.number().int(),
      submittedAt: DateSchema.nullable(),
      confirmedAt: DateSchema.nullable()
    })
    .nullable()
});

export const EarningsRequestsSchema = z.object({
  data: z.array(EarningsRequestSchema),
  pagination: OffsetPaginationSchema
});

export const EarningsPayoutsSchema = z.object({
  data: z.array(EarningsPayoutSchema),
  pagination: OffsetPaginationSchema
});

export type EarningsSummary = z.infer<typeof EarningsSummarySchema>;
export type EarningsListInput = z.infer<typeof EarningsListInputSchema>;
export type EarningsRequest = z.infer<typeof EarningsRequestSchema>;
export type EarningsPayout = z.infer<typeof EarningsPayoutSchema>;
export type EarningsRequests = z.infer<typeof EarningsRequestsSchema>;
export type EarningsPayouts = z.infer<typeof EarningsPayoutsSchema>;
