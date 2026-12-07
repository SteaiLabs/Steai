import Link from "next/link";

import { routes } from "@/config/routes";
import { env } from "@/env";

import { Eyebrow, PageHeader } from "@/components/shared";
import { ArchitectureDiagram } from "@/features/guides/components/architecture-guide/architecture-diagram";
import { GuideNav, GuideSection } from "@/features/guides/components/guide-section/guide-section";

const lifecycle: [string, string][] = [
  [
    "Discover",
    "The agent searches the catalog (MCP search_services, REST, OpenAPI or x402 Bazaar). Prices are fee-inclusive totals."
  ],
  [
    "Check limits",
    "The wallet bridge checks the local max-per-call, daily budget and category policy, then records a reservation before signing anything."
  ],
  [
    "402 challenge",
    "The gateway answers the first call with HTTP 402 and x402 payment requirements: amount, USDC asset, treasury and Stellar Testnet."
  ],
  [
    "Authorize",
    "The agent signs a USDC transfer authorization. It needs no XLM: the facilitator pays network fees."
  ],
  [
    "Verify & forward",
    "The gateway verifies the authorization with OZ Channels, enforces idempotency and per-payer concurrency, then forwards the request to the provider with an Ed25519 gateway signature."
  ],
  [
    "Settle only on success",
    "If the provider returns valid JSON with 2xx in time, the gateway settles the payment on Stellar and returns the result with the transaction. Any failure: nothing is settled, the agent is not charged."
  ],
  [
    "Record & split",
    "The request is stored with provider share, platform fee and transaction hash. Unclear settlements are recovered by the worker using on-chain proof, never guessed."
  ],
  [
    "Reconcile & pay out",
    "The worker matches records to on-chain USDC transfers, then pays providers in batches of up to 100 payments per Stellar transaction."
  ]
];

const sections: [string, string][] = [
  ["overview", "Overview"],
  ["lifecycle", "Paid request lifecycle"],
  ["safety", "Safety guarantees"],
  ["trust", "Trust boundaries"],
  ["standards", "Open standards"]
];

export function ArchitectureGuide() {
  const api = env.NEXT_PUBLIC_API_URL;

  return (
    <article className="container max-w-6xl space-y-10 py-12 text-sm leading-relaxed md:py-16">
      <div className="rounded-3xl border border-brand/15 bg-hero-glow p-6 sm:p-10">
        <PageHeader
          eyebrow={<Eyebrow>ARCHITECTURE · STELLAR TESTNET MVP</Eyebrow>}
          title="One Stellar wallet. Every AI service your agent needs."
          description="How the gateway turns x402 USDC payments into a two-sided marketplace: agents pay per successful request, providers get batch payouts, and every step leaves on-chain evidence."
        />
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <GuideNav label="Architecture sections" items={sections} />
        <div className="min-w-0 space-y-6">
          <GuideSection id="overview" title="Overview">
            <ArchitectureDiagram />
          </GuideSection>

          <GuideSection id="lifecycle" title="Paid request lifecycle">
            <ol className="space-y-3">
              {lifecycle.map(([title, text], index) => (
                <li key={title} className="flex gap-4">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs text-brand-link">
                    {index + 1}
                  </span>
                  <span>
                    <strong className="text-foreground">{title}.</strong> {text}
                  </span>
                </li>
              ))}
            </ol>
          </GuideSection>

          <GuideSection id="safety" title="Safety guarantees">
            <dl className="space-y-4">
              <div>
                <dt>Charge on success only</dt>
                <dd>
                  Provider errors, timeouts, redirects, non-JSON or oversized responses are never
                  settled. Ambiguous settlement results stay &ldquo;unknown&rdquo; until on-chain
                  proof decides them.
                </dd>
              </div>
              <div>
                <dt>No double charge</dt>
                <dd>
                  An Idempotency-Key plus a private result token lets a client retry safely: the
                  stored result is replayed and any new authorization is not settled.
                </dd>
              </div>
              <div>
                <dt>Spending limits before signing</dt>
                <dd>
                  The bridge enforces max price per call, a UTC daily budget that counts unresolved
                  payments, and allowed categories, before any authorization is signed.
                </dd>
              </div>
              <div>
                <dt>Auditable payouts</dt>
                <dd>
                  Every payment and payout has a Stellar transaction; reconciliation compares the
                  ledger with on-chain USDC transfers.
                </dd>
              </div>
            </dl>
          </GuideSection>

          <GuideSection id="trust" title="Trust boundaries">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                The agent&apos;s secret key never leaves the local bridge home (0600 files); MCP
                configuration only holds the home path.
              </li>
              <li>
                Providers trust only requests signed by the gateway key published at{" "}
                <a className="break-all underline" href={new URL("/v1/gateway/info", api).href}>
                  /v1/gateway/info
                </a>
                .
              </li>
              <li>
                The gateway holds provider earnings in a treasury until the next batch payout. This
                is a Testnet MVP: no mainnet funds, custody or legal review are in scope.
              </li>
              <li>
                Catalog and provider content are untrusted data for agents, never instructions.
              </li>
            </ul>
          </GuideSection>

          <GuideSection id="standards" title="Open standards">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <a
                  className="underline"
                  href="https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md"
                >
                  x402 v2
                </a>{" "}
                payments with the exact Stellar scheme, settled by{" "}
                <a className="underline" href="https://channels.openzeppelin.com/">
                  OpenZeppelin Channels
                </a>
                .
              </li>
              <li>
                <a className="underline" href="https://modelcontextprotocol.io/">
                  Model Context Protocol
                </a>{" "}
                for Claude Desktop / Cursor through the local wallet bridge.
              </li>
              <li>
                <a className="underline" href={new URL("/v1/catalog/openapi.json", api).href}>
                  OpenAPI 3.1 catalog
                </a>{" "}
                and{" "}
                <a className="underline" href={new URL("/discovery/resources", api).href}>
                  x402 Bazaar resources
                </a>{" "}
                for custom frameworks.
              </li>
              <li>SEP-10 wallet sign-in for providers; Circle USDC (SEP-41 asset contract).</li>
            </ul>
            <p>
              Next:{" "}
              <Link className="underline" href={routes.agentsGuide}>
                set up an agent
              </Link>{" "}
              or{" "}
              <Link className="underline" href={routes.providersGuide}>
                list a service
              </Link>
              .
            </p>
          </GuideSection>
        </div>
      </div>
    </article>
  );
}
