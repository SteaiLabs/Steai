import type { Metadata } from "next";

import { ProviderServicesPage } from "@/features/provider";

export const metadata: Metadata = {
  title: "Provider Services"
};

export default function DashboardServicesPage() {
  return <ProviderServicesPage />;
}
