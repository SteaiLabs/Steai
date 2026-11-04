import type { EarningsPayout } from "@/features/earnings/schemas/earnings.schema";

const statusLabels = {
  request: {
    0: "Created",
    1: "Verified",
    2: "Forwarded",
    3: "Settled (collection)",
    4: "Provider failed",
    5: "Settlement failed",
    6: "Settling",
    7: "Settlement unknown",
    8: "Provider timeout",
    9: "Expired"
  },
  reconciliation: { 0: "Pending", 1: "Matched", 2: "Mismatch", 3: "Not found" },
  earnings: {
    0: "Unverified",
    1: "Pending",
    2: "In payout · not paid",
    3: "Paid",
    4: "Unresolved",
    5: "Not payable"
  },
  payout: { 0: "Pending", 1: "Confirmed item", 2: "Failed" },
  batch: { 0: "Pending", 1: "Submitted · not paid", 2: "Confirmed batch", 3: "Failed" },
  trigger: { 0: "Schedule", 1: "Threshold", 2: "Manual" }
} satisfies Record<string, Partial<Record<number, string>>>;

export const earningsStatusLabel = (kind: keyof typeof statusLabels, status: number): string => {
  const labels: Partial<Record<number, string>> = statusLabels[kind];
  return labels[status] ?? `Unknown (${status})`;
};

export const isPaidPayout = (payout: EarningsPayout): boolean =>
  payout.status === 1 && payout.batch?.status === 2 && payout.batch.reconciliationStatus === 1;
