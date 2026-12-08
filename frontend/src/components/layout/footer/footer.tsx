import Link from "next/link";

import { routes } from "@/config/routes";
import { siteConfig } from "@/config/site.config";
import { env } from "@/env";

import { BrandLogo } from "@/components/shared";

const linkClassName = "text-muted-foreground transition-colors hover:text-foreground";

export function Footer() {
  return (
    <footer className="border-t bg-card dark:bg-brand-deep/60">
      <div className="container grid max-w-6xl gap-10 py-12 sm:grid-cols-[1.5fr_1fr_1fr]">
        <div className="space-y-3">
          <Link href={routes.home} aria-label="Steai home" className="inline-block">
            <BrandLogo size="sm" />
          </Link>
          <p className="max-w-xs text-sm text-muted-foreground">{siteConfig.tagline}</p>
        </div>
        <nav aria-labelledby="footer-product" className="space-y-3 text-sm">
          <h2
            id="footer-product"
            className="font-mono text-xs tracking-widest text-foreground uppercase"
          >
            Product
          </h2>
          <ul className="space-y-2">
            <li>
              <Link className={linkClassName} href={routes.services}>
                Explorer
              </Link>
            </li>
            <li>
              <Link className={linkClassName} href={routes.dashboard.services}>
                Provider Portal
              </Link>
            </li>
            {env.NEXT_PUBLIC_FEEDBACK_URL ? (
              <li>
                <a
                  className={linkClassName}
                  href={env.NEXT_PUBLIC_FEEDBACK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Feedback<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
        <nav aria-labelledby="footer-docs" className="space-y-3 text-sm">
          <h2
            id="footer-docs"
            className="font-mono text-xs tracking-widest text-foreground uppercase"
          >
            Docs
          </h2>
          <ul className="space-y-2">
            <li>
              <Link className={linkClassName} href={routes.agentsGuide}>
                For agents
              </Link>
            </li>
            <li>
              <Link className={linkClassName} href={routes.providersGuide}>
                For providers
              </Link>
            </li>
            <li>
              <Link className={linkClassName} href={routes.architecture}>
                Architecture
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="border-t">
        <div className="container flex max-w-6xl flex-wrap items-center justify-between gap-3 py-4 font-mono text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-star" aria-hidden="true" />
            stellar:testnet
          </span>
          <span>x402 · USDC · per-request settlement</span>
        </div>
      </div>
    </footer>
  );
}
