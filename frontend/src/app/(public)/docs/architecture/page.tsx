import type { Metadata } from "next";

import { routes } from "@/config/routes";

import { ArchitectureGuide } from "@/features/guides";

export const metadata: Metadata = {
  title: "Architecture",
  description:
    "How the Steai AI Service Gateway works: x402 USDC payments on Stellar, charge on success, ledger, reconciliation and batch payouts.",
  alternates: { canonical: routes.architecture }
};

export default function ArchitecturePage() {
  return <ArchitectureGuide />;
}
