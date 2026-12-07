import type { PropsWithChildren, ReactElement } from "react";

import { DashboardShell } from "@/features/dashboard";

/** Signed-in Provider Portal frame: sidebar, header and auth redirect. */
export default function DashboardLayout({ children }: PropsWithChildren): ReactElement {
  return <DashboardShell>{children}</DashboardShell>;
}
