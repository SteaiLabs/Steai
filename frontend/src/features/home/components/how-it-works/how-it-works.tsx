import Link from "next/link";

import { BadgeCheck, Layers3, Wallet } from "lucide-react";

import { routes } from "@/config/routes";

const steps = [
  {
    icon: Layers3,
    actor: "Provider",
    title: "List your API",
    description:
      "Sign in with a Stellar wallet, verify your domain, and define your endpoint, JSON formats, and USDC price."
  },
  {
    icon: Wallet,
    actor: "Agent",
    title: "Agent pays with x402",
    description:
      "The gateway requests payment over HTTP. The agent pays in USDC; the facilitator covers network fees, so the payer needs no XLM."
  },
  {
    icon: BadgeCheck,
    actor: "Gateway",
    title: "Forward & settle on success",
    description: "The gateway signs the provider request and settles successful calls on Stellar."
  }
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-24 bg-background py-16 md:py-24">
      <div className="container max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="max-w-xl text-3xl font-bold tracking-tight md:text-4xl">
            From endpoint to paid request
          </h2>
          <Link
            href={routes.architecture}
            className="text-sm font-medium text-brand-link underline-offset-4 hover:underline"
          >
            Read the architecture →
          </Link>
        </div>
        <ol className="mt-10 grid overflow-hidden rounded-xl border bg-card md:grid-cols-3 md:divide-x">
          {steps.map(({ icon: Icon, actor, title, description }, index) => (
            <li
              key={title}
              className="group relative flex flex-col gap-4 border-b p-6 transition-colors last:border-b-0 hover:bg-muted/40 md:border-b-0 md:p-8"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-linear-to-r from-brand to-star transition-transform group-hover:scale-x-100 motion-reduce:transition-none"
              />
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand-gradient text-white">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
                  Step {index + 1} · {actor}
                </span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
