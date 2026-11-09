import Link from "next/link";

import { routes } from "@/config/routes";
import { env } from "@/env";

import { AgentGuideSafety } from "@/features/explorer/components/agent-guide/AgentGuideSafety";
import { AgentGuideSetup } from "@/features/explorer/components/agent-guide/AgentGuideSetup";
import { AgentGuideTools } from "@/features/explorer/components/agent-guide/AgentGuideTools";
import { AgentGuideTroubleshooting } from "@/features/explorer/components/agent-guide/AgentGuideTroubleshooting";

export function AgentGuide() {
  const gateway = env.NEXT_PUBLIC_API_URL;

  return (
    <article className="container mx-auto max-w-4xl space-y-8 px-4 py-12 text-sm leading-relaxed md:py-16">
      <header className="space-y-4">
        <p className="text-xs font-medium tracking-wide text-muted-foreground">
          FOR AGENTS · STELLAR TESTNET ONLY
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          Give your agent a wallet, not your keys
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          Discover paid APIs, pay in Testnet USDC within local spending limits, and recover
          uncertain calls without authorizing a second payment. No mainnet support.
        </p>
        <Link className="inline-block underline underline-offset-4" href={routes.services}>
          Browse the Service Explorer
        </Link>
      </header>
      <nav
        aria-label="Agent guide sections"
        className="flex flex-wrap gap-x-5 gap-y-3 rounded-xl bg-muted p-4"
      >
        <a className="underline" href="#setup">
          Wallet & client setup
        </a>
        <a className="underline" href="#tools">
          Four tools
        </a>
        <a className="underline" href="#limits">
          Limits & recovery
        </a>
        <a className="underline" href="#catalog">
          Open catalog
        </a>
        <a className="underline" href="#troubleshooting">
          Troubleshooting
        </a>
      </nav>
      <AgentGuideSetup gateway={gateway} />
      <AgentGuideTools />
      <AgentGuideSafety />
      <section
        id="catalog"
        aria-labelledby="catalog-title"
        className="scroll-mt-24 space-y-4 rounded-xl border p-5 sm:p-8"
      >
        <h2 id="catalog-title" className="text-2xl font-semibold">
          Open catalog & custom frameworks
        </h2>
        <p>
          Discover services through OpenAPI or x402 Bazaar on the configured gateway. These links
          require that gateway to be running; they do not imply a hosted public deployment. Inspect
          service formats and fee-inclusive pricing before purchasing.
        </p>
        <div className="flex flex-wrap gap-4">
          <a
            className="underline underline-offset-4"
            href={new URL("/v1/catalog/openapi.json", gateway).href}
          >
            OpenAPI catalog
          </a>
          <a
            className="underline underline-offset-4"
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
          and select Custom agent for a TypeScript x402 example and its call URL. That snippet is
          not the durable wallet bridge: it does not implement the shared ledger, reservations,
          category policy or daily budgets. You must implement durable policy and recovery yourself
          before using it for autonomous spending. Never put secrets in browser code or MCP config.
        </p>
      </section>
      <AgentGuideTroubleshooting />
    </article>
  );
}
