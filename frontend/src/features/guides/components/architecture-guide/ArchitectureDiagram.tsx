import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Database,
  Globe,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Server,
  ShieldCheck,
  Workflow
} from "lucide-react";

type Node = { icon: LucideIcon; title: string; detail: string };

const layers: { name: string; caption: string; nodes: Node[] }[] = [
  {
    name: "Access layer",
    caption: "Where agents and providers start",
    nodes: [
      {
        icon: Bot,
        title: "AI agent",
        detail: "Claude Desktop, Cursor, or any framework speaking HTTP + x402"
      },
      {
        icon: KeyRound,
        title: "Wallet bridge (local MCP)",
        detail: "Testnet key on your machine, spending limits, durable payment ledger"
      },
      {
        icon: LayoutDashboard,
        title: "Web app",
        detail: "Service Explorer, guides and Provider Portal (Freighter sign-in)"
      }
    ]
  },
  {
    name: "Payment layer",
    caption: "One paid endpoint for every service",
    nodes: [
      {
        icon: Server,
        title: "Steai gateway API",
        detail: "Catalog, OpenAPI, Bazaar, x402 challenge, idempotency, per-payer limits"
      },
      {
        icon: ShieldCheck,
        title: "OZ Channels facilitator",
        detail: "Verifies and settles the USDC authorization, sponsors network fees"
      },
      {
        icon: Globe,
        title: "Provider API",
        detail: "Verifies the gateway signature with the provider kit, returns JSON"
      }
    ]
  },
  {
    name: "Settlement layer",
    caption: "Auditable money flow",
    nodes: [
      {
        icon: Database,
        title: "Ledger (Postgres)",
        detail: "Request, provider share, platform fee and transaction per payment"
      },
      {
        icon: Workflow,
        title: "Background worker",
        detail: "Recovers unclear settlements, reconciles on-chain, batches payouts"
      },
      {
        icon: Landmark,
        title: "Stellar Testnet",
        detail: "USDC transfers into the treasury and batch payouts to providers"
      }
    ]
  }
];

export function ArchitectureDiagram() {
  return (
    <figure className="space-y-4" aria-labelledby="architecture-diagram-caption">
      <div className="space-y-3">
        {layers.map((layer) => (
          <div
            key={layer.name}
            className="rounded-2xl border border-brand/15 bg-secondary/40 p-4 sm:p-5"
          >
            <p className="mb-3 flex flex-wrap items-baseline gap-x-3 text-xs font-semibold tracking-widest text-brand-link uppercase">
              {layer.name}
              <span className="font-normal tracking-normal text-muted-foreground normal-case">
                {layer.caption}
              </span>
            </p>
            <ul className="grid gap-3 md:grid-cols-3">
              {layer.nodes.map(({ icon: Icon, title, detail }) => (
                <li key={title} className="flex gap-3 rounded-xl border bg-card p-4 shadow-sm">
                  <span className="h-fit rounded-lg bg-secondary p-2 text-brand-link">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="space-y-1">
                    <span className="block font-semibold text-foreground">{title}</span>
                    <span className="block text-xs leading-relaxed text-muted-foreground">
                      {detail}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <figcaption id="architecture-diagram-caption" className="text-xs text-muted-foreground">
        Three layers of the Stellar Testnet MVP. Secrets never cross layers: the agent key stays in
        the local bridge, the gateway signing and treasury keys stay on the server.
      </figcaption>
    </figure>
  );
}
