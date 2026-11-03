import Link from "next/link";

import { ArrowRight } from "lucide-react";

import { routes } from "@/config/routes";

import { Button } from "@/ui";

export function Hero() {
  return (
    <section className="container mx-auto max-w-5xl px-4 py-20 md:py-32">
      <p className="mb-6 inline-flex rounded-full border bg-muted px-3 py-1 text-xs font-medium tracking-wide">
        STELLAR TESTNET · USDC · x402
      </p>
      <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance md:text-6xl">
        One Stellar wallet.
        <br />
        Every AI service your agent needs.
      </h1>
      <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
        Turn your API into a paid service. STEAI connects providers and agents with per-request USDC
        payments — no subscriptions or per-provider billing accounts.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href={routes.dashboard.services}>
            Open Provider Portal <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href={routes.howItWorks}>How it works</Link>
        </Button>
      </div>
      <p className="mt-5 text-sm text-muted-foreground">
        Week 1 demo: list a service, publish it, and pay with the testnet script. Test funds only.
      </p>
    </section>
  );
}
