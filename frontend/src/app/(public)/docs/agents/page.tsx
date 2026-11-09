import type { Metadata } from "next";

import { routes } from "@/config/routes";

import { AgentGuide } from "@/features/explorer";

export const metadata: Metadata = {
  title: "For agents",
  description:
    "Set up the local Steai wallet bridge for Claude Desktop or Cursor: Testnet USDC, spending limits, service discovery and safe payment recovery.",
  alternates: { canonical: routes.agentsGuide }
};

export default function AgentsGuidePage() {
  return <AgentGuide />;
}
