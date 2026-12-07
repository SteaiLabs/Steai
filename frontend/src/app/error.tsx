"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { BrandMark } from "@/components/shared/brand/brand-mark";
import { Button } from "@/ui";

export default function Error({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isDev = process.env.NODE_ENV === "development";

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-6 bg-hero-glow px-4 py-16 text-center">
      <BrandMark className="size-20" />
      <h1 className="text-3xl font-semibold tracking-tight">Error</h1>
      <p className="text-muted-foreground">
        Something went wrong!
        {isDev && error?.message && (
          <span className="mt-2 block text-sm text-muted-foreground/80">{error.message}</span>
        )}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => reset()}>Try again</Button>
        <Button asChild variant="outline">
          <Link href={routes.home}>Go to home</Link>
        </Button>
      </div>
    </main>
  );
}
