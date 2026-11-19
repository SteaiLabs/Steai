import Link from "next/link";

import { routes } from "@/config/routes";
import { siteConfig } from "@/config/site.config";
import { env } from "@/env";

import { BrandLogo } from "@/components/shared";
import { Badge } from "@/ui";

export function Footer() {
  return (
    <footer className="border-t bg-card py-10 dark:bg-brand-deep">
      <div className="container flex max-w-6xl flex-col justify-between gap-8 sm:flex-row sm:items-center">
        <div className="space-y-3">
          <Link href={routes.home} aria-label="Steai home">
            <BrandLogo size="sm" />
          </Link>
          <p className="text-sm text-muted-foreground">{siteConfig.tagline}</p>
        </div>
        <div className="flex flex-col gap-5 sm:items-end">
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-6 text-sm font-medium">
            <Link
              className="text-brand-link underline-offset-4 hover:underline"
              href={routes.services}
            >
              Explorer
            </Link>
            <Link
              className="text-brand-link underline-offset-4 hover:underline"
              href={routes.agentsGuide}
            >
              For agents
            </Link>
            <Link
              className="text-brand-link underline-offset-4 hover:underline"
              href={routes.providersGuide}
            >
              For providers
            </Link>
            <Link
              className="text-brand-link underline-offset-4 hover:underline"
              href={routes.architecture}
            >
              Architecture
            </Link>
            {env.NEXT_PUBLIC_FEEDBACK_URL ? (
              <a
                className="text-brand-link underline-offset-4 hover:underline"
                href={env.NEXT_PUBLIC_FEEDBACK_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Feedback<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </nav>
          <Badge variant="brand" className="w-fit gap-2">
            <span className="size-1.5 rounded-full bg-star" aria-hidden="true" />
            Stellar Testnet
          </Badge>
        </div>
      </div>
    </footer>
  );
}
