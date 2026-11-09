"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { routes } from "@/config/routes";

import { useAuthStore } from "@/stores/auth.store";

import { BrandMark } from "@/components/shared";
import { Button } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { DashboardHeader } from "@/features/dashboard/components/dashboard-header/DashboardHeader";
import { DashboardSidebar } from "@/features/dashboard/components/dashboard-sidebar/DashboardSidebar";

export function DashboardShell({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const router = useRouter();
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const hasLoggedOut = useAuthStore((state) => state.hasLoggedOut);
  const session = useAuthStore((state) => state.session);
  const currentUserQuery = useCurrentUser();
  const hasCurrentUser = currentUserQuery.data !== undefined;

  useEffect(() => {
    if (hasHydrated && !hasLoggedOut && !session) {
      router.replace(routes.signIn);
    }
  }, [hasHydrated, hasLoggedOut, router, session]);

  if (hasHydrated && !hasLoggedOut && session && currentUserQuery.isError && !hasCurrentUser) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <section className="w-full max-w-md space-y-5 rounded-3xl border bg-card p-8 shadow-lg shadow-brand/5">
          <BrandMark className="size-14" />
          <h1 className="text-xl font-semibold">Unable to load your account</h1>
          <p role="alert" className="text-sm text-destructive">
            {currentUserQuery.error.message}
          </p>
          <Button onClick={() => void currentUserQuery.refetch()}>Retry</Button>
        </section>
      </main>
    );
  }

  if (!hasHydrated || (!hasLoggedOut && (!session || !hasCurrentUser))) {
    return (
      <div
        role="status"
        aria-label="Loading your account"
        className="flex min-h-screen items-center justify-center bg-hero-glow"
      >
        <BrandMark className="size-16 motion-safe:animate-pulse" />
        <span className="sr-only">Loading your account…</span>
      </div>
    );
  }

  if (hasLoggedOut) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-hero-glow p-4">
        <section className="w-full max-w-md space-y-6 rounded-3xl border bg-card p-8 text-card-foreground shadow-lg shadow-brand/5">
          <BrandMark className="size-14" />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">You have logged out</h1>
            <p className="text-sm text-muted-foreground">
              Your session has ended. Sign in again to access the dashboard.
            </p>
          </div>
          <Button asChild>
            <Link href={routes.signIn} aria-label="Sign in">
              Sign in
            </Link>
          </Button>
        </section>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen flex-col md:flex-row">
        <DashboardSidebar />
        <div className="flex min-h-screen min-w-0 flex-1 flex-col">
          <DashboardHeader />
          <main className="flex-1 p-4 py-8 sm:p-6 md:p-8 lg:p-10">{children}</main>
        </div>
      </div>
    </div>
  );
}
