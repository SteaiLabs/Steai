import type { Metadata } from "next";

import { EarningsPage } from "@/features/earnings";

export const metadata: Metadata = {
  title: "Provider Earnings"
};

export default function DashboardEarningsPage() {
  return <EarningsPage />;
}
