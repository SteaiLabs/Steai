import type { Metadata } from "next";

import { routes } from "@/config/routes";

import { ProviderGuide } from "@/features/guides";

export const metadata: Metadata = {
  title: "For providers",
  description:
    "List your API on Steai: Testnet wallet, domain verification, gateway signature verification, USDC pricing, earnings and batch payouts on Stellar.",
  alternates: { canonical: routes.providersGuide }
};

export default function ProvidersGuidePage() {
  return <ProviderGuide />;
}
