import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { routes } from "@/config/routes";

import { BrandMark } from "@/components/shared/brand/brand-mark";
import { Button } from "@/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-hero-glow px-4 py-16">
      <section className="flex w-full max-w-lg flex-col items-center gap-6 rounded-3xl border bg-card p-8 text-center shadow-xl shadow-brand/5 sm:p-12">
        <BrandMark className="size-20" />
        <p className="font-mono text-sm tracking-widest text-brand-link">404</p>
        <h1 className="text-3xl font-semibold tracking-tight">Not Found</h1>
        <p className="text-muted-foreground">Could not find requested resource</p>
        <Button asChild>
          <Link href={routes.home}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Return Home
          </Link>
        </Button>
      </section>
    </main>
  );
}
