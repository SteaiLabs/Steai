"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { BrandMark } from "@/components/shared/brand/brand-mark";

import "@/styles/tailwind.css";

export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isDev = process.env.NODE_ENV === "development";

  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-hero-glow px-4 py-16 text-center">
          <BrandMark className="size-20" />
          <h1 className="text-3xl font-semibold tracking-tight">Something went wrong!</h1>
          {isDev && error?.message && (
            <p className="text-sm text-muted-foreground">{error.message}</p>
          )}
          <div className="flex flex-wrap justify-center gap-3">
            <button
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground ring-offset-background transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              onClick={() => reset()}
            >
              Try again
            </button>
            <Link
              href={routes.home}
              className="inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium ring-offset-background transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
            >
              Go to home
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
