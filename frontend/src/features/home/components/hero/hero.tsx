import Link from "next/link";

import { ArrowRight } from "lucide-react";

import { routes } from "@/config/routes";

import { Eyebrow } from "@/components/shared";
import { Button } from "@/ui";
import { RequestTrace } from "@/features/home/components/request-trace/request-trace";

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden border-b bg-hero-glow">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-grid [mask-image:radial-gradient(ellipse_80%_70%_at_30%_20%,black,transparent_75%)]"
      />
      <div className="container grid max-w-6xl items-center gap-12 py-16 md:py-24 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <Eyebrow />
          <h1 className="mt-6 max-w-3xl text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-5xl lg:text-[3.6rem]">
            Every AI service your agent needs,{" "}
            <span className="text-brand-gradient">paid per request.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            Turn your API into a paid service. Steai connects providers and agents through one
            Stellar wallet and per-request USDC payments — no subscriptions or per-provider billing
            accounts.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href={routes.dashboard.services}>
                Open Provider Portal <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="link" size="lg" className="px-2">
              <Link href={routes.services}>Explore services →</Link>
            </Button>
          </div>
          <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t pt-6">
            {[
              ["Payment", "x402"],
              ["Asset", "USDC"],
              ["Gas for payer", "0 XLM"]
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-mono text-sm font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <RequestTrace />
      </div>
    </section>
  );
}
