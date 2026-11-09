import Link from "next/link";

import { routes } from "@/config/routes";
import { env } from "@/env";

import { Eyebrow, PageHeader } from "@/components/shared";
import { Button } from "@/ui";
import { AgentGuideSafety } from "@/features/explorer/components/agent-guide/AgentGuideSafety";
import { AgentGuideSetup } from "@/features/explorer/components/agent-guide/AgentGuideSetup";
import { AgentGuideTools } from "@/features/explorer/components/agent-guide/AgentGuideTools";
import { AgentGuideTroubleshooting } from "@/features/explorer/components/agent-guide/AgentGuideTroubleshooting";

export function AgentGuide() {
  const gateway = env.NEXT_PUBLIC_API_URL;

  return (
    <article className="container max-w-6xl space-y-10 py-12 text-sm leading-relaxed md:py-16">
      <div className="rounded-3xl border border-brand/15 bg-hero-glow p-6 sm:p-10">
        <PageHeader
          eyebrow={<Eyebrow>FOR AGENTS · STELLAR TESTNET ONLY</Eyebrow>}
          title="Give your agent a wallet, not your keys"
          description="Discover paid APIs, pay in Testnet USDC within local spending limits, and recover uncertain calls without authorizing a second payment. No mainnet support."
        />
        <Button asChild variant="link" className="mt-4 px-0">
          <Link href={routes.services}>Browse the Service Explorer</Link>
        </Button>
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="Agent guide sections"
          className="flex flex-wrap gap-2 rounded-2xl border bg-card p-3 lg:sticky lg:top-28 lg:flex-col"
        >
          {[
            ["setup", "Wallet & client setup"],
            ["tools", "Four tools"],
            ["limits", "Limits & recovery"],
            ["catalog", "Open catalog"],
            ["troubleshooting", "Troubleshooting"]
          ].map(([id, label]) => (
            <a
              key={id}
              className="rounded-xl px-3 py-2.5 font-medium text-brand-link transition-colors hover:bg-accent"
              href={"#" + id}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="min-w-0 space-y-6">
          <AgentGuideSetup gateway={gateway} />
          <AgentGuideTools />
          <AgentGuideSafety />
          <section
            id="catalog"
            aria-labelledby="catalog-title"
            className="scroll-mt-28 space-y-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&>p]:text-muted-foreground"
          >
            <h2 id="catalog-title" className="text-2xl font-semibold">
              Open catalog & custom frameworks
            </h2>
            <p>
              Discover services through OpenAPI or x402 Bazaar on the configured gateway. These
              links require that gateway to be running; they do not imply a hosted public
              deployment. Inspect service formats and fee-inclusive pricing before purchasing.
            </p>
            <div className="flex flex-wrap gap-4">
              <a
                className="inline-flex min-h-10 items-center rounded-lg border border-brand/20 bg-secondary px-4 py-2 font-medium text-brand-link hover:bg-accent"
                href={new URL("/v1/catalog/openapi.json", gateway).href}
              >
                OpenAPI catalog
              </a>
              <a
                className="inline-flex min-h-10 items-center rounded-lg border border-brand/20 bg-secondary px-4 py-2 font-medium text-brand-link hover:bg-accent"
                href={new URL("/discovery/resources", gateway).href}
              >
                x402 Bazaar resources
              </a>
            </div>
            <p>
              Building your own framework? Open a service in the{" "}
              <Link className="underline" href={routes.services}>
                Explorer
              </Link>{" "}
              and select Custom agent for a TypeScript x402 example and its call URL. That snippet
              is not the durable wallet bridge: it does not implement the shared ledger,
              reservations, category policy or daily budgets. You must implement durable policy and
              recovery yourself before using it for autonomous spending. Never put secrets in
              browser code or MCP config.
            </p>
          </section>
          <AgentGuideTroubleshooting />
        </div>
      </div>
    </article>
  );
}
