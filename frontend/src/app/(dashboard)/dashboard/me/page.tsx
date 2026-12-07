import type { ReactElement } from "react";
import type { Metadata } from "next";

import { MeOverview } from "@/features/dashboard";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage(): ReactElement {
  return <MeOverview />;
}
