import type { PropsWithChildren, ReactElement } from "react";

import { Footer, Header } from "@/components/layout";

/** Marketing, Service Explorer and guides share the public header and footer. */
export default function PublicLayout({ children }: PropsWithChildren): ReactElement {
  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
