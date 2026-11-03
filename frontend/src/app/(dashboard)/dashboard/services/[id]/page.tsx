import type { Metadata } from "next";

import { ProviderServiceEditPage } from "@/features/provider";

export const metadata: Metadata = { title: "Edit service" };

export default async function EditServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProviderServiceEditPage id={id} />;
}
