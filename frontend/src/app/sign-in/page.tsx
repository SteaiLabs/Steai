import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { routes } from "@/config/routes";

import { BrandLogo, BrandMark, StarGlyph, ThemeSwitcher } from "@/components/shared";
import { SignInForm } from "@/features/auth";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen flex-col bg-hero-glow">
      <header className="container flex max-w-6xl items-center justify-between py-6">
        <Link href={routes.home} aria-label="Steai home">
          <BrandLogo />
        </Link>
        <ThemeSwitcher />
      </header>
      <section className="container flex max-w-5xl flex-1 flex-col justify-center py-10 sm:py-16">
        <div className="grid overflow-hidden rounded-3xl border bg-card shadow-xl shadow-brand/5 md:grid-cols-2">
          <div className="relative flex flex-col justify-between gap-8 overflow-hidden bg-brand-gradient p-8 text-white sm:p-12">
            <div
              className="pointer-events-none absolute -top-20 -right-20 size-80 rounded-full border border-white/15"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between">
              <BrandMark className="size-20 shadow-lg" />
              <StarGlyph className="size-8" />
            </div>
            <div>
              <p className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
                One wallet,
                <br />
                every AI service
              </p>
              <p className="mt-5 font-mono text-xs tracking-wide text-lavender">
                STELLAR TESTNET · USDC · x402
              </p>
            </div>
          </div>
          <div className="flex items-center p-3 sm:p-6">
            <SignInForm />
          </div>
        </div>
        <Link
          href={routes.home}
          className="mt-6 inline-flex w-fit items-center gap-2 text-sm text-brand-link hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Return Home
        </Link>
      </section>
    </main>
  );
}
