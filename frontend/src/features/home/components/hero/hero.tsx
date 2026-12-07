import Link from "next/link";

import { ArrowRight } from "lucide-react";

import { routes } from "@/config/routes";

import { BrandMark, Eyebrow, StarGlyph } from "@/components/shared";
import { Button } from "@/ui";

export function Hero() {
  return (
    <section className="relative overflow-hidden border-b bg-hero-glow">
      <div className="relative container grid max-w-6xl items-center gap-8 py-16 md:grid-cols-[1.35fr_1fr] md:py-28">
        <div className="relative z-10">
          <Eyebrow />
          <h1 className="mt-7 max-w-3xl text-4xl leading-[1.08] font-semibold tracking-[-0.045em] text-balance sm:text-5xl lg:text-6xl">
            One Stellar wallet.
            <br />
            <span className="text-brand-link">Every AI service</span> your agent needs.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            Turn your API into a paid service. Steai connects providers and agents with per-request
            USDC payments — no subscriptions or per-provider billing accounts.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg" variant="star">
              <Link href={routes.dashboard.services}>
                Open Provider Portal <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href={routes.services}>Explore services</Link>
            </Button>
          </div>
        </div>
        <div
          className="relative mx-auto flex aspect-square w-full max-w-80 items-center justify-center md:max-w-none"
          aria-hidden="true"
        >
          <div className="absolute inset-2 rounded-full border border-brand/15" />
          <div className="absolute inset-10 rounded-full border border-brand/15 bg-lavender/10" />
          <div className="absolute inset-20 rounded-full bg-brand/15 blur-3xl" />
          <BrandMark className="relative size-40 -rotate-6 shadow-2xl shadow-brand/20 sm:size-48 lg:size-56" />
          <StarGlyph className="absolute top-6 right-10 size-12 motion-safe:animate-star-float" />
          <StarGlyph className="absolute bottom-12 left-8 size-8 fill-lavender motion-safe:animate-star-float" />
          <span className="absolute top-20 left-8 size-3 rounded-full bg-lavender" />
          <span className="absolute right-6 bottom-24 size-2 rounded-full bg-star" />
          <span className="absolute right-1 bottom-7 rounded-full border bg-card px-4 py-2 font-mono text-xs text-brand-link shadow-sm">
            USDC / x402
          </span>
        </div>
      </div>
    </section>
  );
}
