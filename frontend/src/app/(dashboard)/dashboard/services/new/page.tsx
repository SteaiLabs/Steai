import type { Metadata } from "next";

import { ProviderServiceForm } from "@/features/provider";

export const metadata: Metadata = { title: "New service" };

export default function NewServicePage() {
  return <ProviderServiceForm mode="create" />;
}
