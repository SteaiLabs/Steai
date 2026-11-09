import type { Metadata } from "next";

import { ServiceDetail } from "@/features/explorer";

export const metadata: Metadata = {
  title: "Service details",
  description: "Explore service pricing, formats and agent setup on Stellar Testnet."
};

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ServiceDetail slug={slug} />;
}
