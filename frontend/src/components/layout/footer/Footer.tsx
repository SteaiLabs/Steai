import Link from "next/link";

import { routes } from "@/config/routes";
import { env } from "@/env";

export function Footer() {
  return (
    <footer className="border-t px-4 py-8 text-sm text-muted-foreground">
      <div className="container mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 sm:flex-row">
        <p>STEAI · Stellar Testnet</p>
        <nav aria-label="Footer navigation" className="flex flex-wrap justify-center gap-4">
          <Link className="underline underline-offset-4" href={routes.services}>
            Explorer
          </Link>
          <Link className="underline underline-offset-4" href={routes.agentsGuide}>
            For agents
          </Link>
          {env.NEXT_PUBLIC_FEEDBACK_URL ? (
            <a
              className="underline underline-offset-4"
              href={env.NEXT_PUBLIC_FEEDBACK_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Feedback<span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </nav>
      </div>
    </footer>
  );
}
