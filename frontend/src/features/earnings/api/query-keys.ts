import type { EarningsListInput } from "@/features/earnings/schemas/earnings.schema";

export const earningsKeys = {
  all: ["provider-earnings"] as const,
  owner: (ownerId: string) => [...earningsKeys.all, ownerId] as const,
  summary: (ownerId: string) => [...earningsKeys.owner(ownerId), "summary"] as const,
  payouts: (ownerId: string, input: EarningsListInput) =>
    [...earningsKeys.owner(ownerId), "payouts", input] as const,
  requests: (ownerId: string, input: EarningsListInput) =>
    [...earningsKeys.owner(ownerId), "requests", input] as const
};
