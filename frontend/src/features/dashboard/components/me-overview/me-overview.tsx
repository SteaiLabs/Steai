"use client";

import Image from "next/image";

import { formatAddress } from "@/lib/format-address";

import { PageHeader, StarGlyph } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";

export function MeOverview() {
  const { data: user, isPending, isError, error } = useCurrentUser();

  if (isPending) {
    return <div className="h-56 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />;
  }

  if (isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Me</CardTitle>
          <CardDescription>
            {error instanceof Error ? error.message : "An error occurred."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!user) {
    return null;
  }

  const displayName = user.username?.trim() || formatAddress(user.walletAddress);

  return (
    <section className="mx-auto max-w-6xl space-y-8">
      <PageHeader eyebrow="Provider portal · Stellar Testnet" title="Me" />

      <Card className="overflow-hidden pt-0">
        <CardHeader className="border-b bg-hero-glow pt-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-brand/20 bg-secondary">
              {user.image ? (
                <Image
                  src={user.image}
                  alt={displayName}
                  className="object-cover"
                  fill
                  unoptimized
                />
              ) : (
                <StarGlyph className="size-8" />
              )}
            </div>
            <div className="space-y-1">
              <CardTitle className="text-2xl break-all">{displayName}</CardTitle>
              <CardDescription>{formatAddress(user.walletAddress)}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 pb-2 md:grid-cols-2 [&>div]:rounded-xl [&>div]:border [&>div]:bg-muted/30 [&>div]:p-5">
          <div className="space-y-1">
            <div className="text-sm font-medium text-muted-foreground">User ID</div>
            <div className="text-sm break-all">{user.id}</div>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-medium text-muted-foreground">Joined</div>
            <div className="text-sm">{new Date(user.createdAt).toLocaleString()}</div>
          </div>
          <div className="space-y-1 md:col-span-2">
            <div className="text-sm font-medium text-muted-foreground">Bio</div>
            <div className="text-sm">{user.bio || "No bio provided."}</div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
