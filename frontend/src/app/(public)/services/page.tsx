import type { Metadata } from "next";

import { ExplorerPage } from "@/features/explorer";

export const metadata: Metadata = {
  title: "Service Explorer",
  description:
    "Discover paid APIs for your agent on Stellar testnet. Compare fee-inclusive USDC prices and real 30-day activity."
};

export default function ServicesPage() {
  return <ExplorerPage />;
}
