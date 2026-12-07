"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { CircleUserRound, Coins, Layers3, Wallet } from "lucide-react";

import { routes } from "@/config/routes";

import { cn } from "@/lib/utils";

import { BrandLogo, StarGlyph } from "@/components/shared";

const navigationItems = [
  { href: routes.dashboard.services, icon: Layers3, label: "Services" },
  { href: routes.dashboard.earnings, icon: Coins, label: "Earnings" },
  { href: routes.dashboard.wallet, icon: Wallet, label: "Wallet" },
  { href: routes.dashboard.me, icon: CircleUserRound, label: "Profile" }
] as const;

export function DashboardSidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex shrink-0 flex-col border-b border-sidebar-border bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-60 md:border-r md:border-b-0">
      <div className="hidden h-20 items-center border-b border-sidebar-border px-6 md:flex">
        <Link href={routes.home} aria-label="Steai home">
          <BrandLogo className="text-white" />
        </Link>
      </div>
      <nav
        aria-label="Provider navigation"
        className="grid grid-cols-4 gap-1 p-2 md:flex md:flex-col md:gap-2 md:p-4 md:pt-8"
      >
        {navigationItems.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex min-w-0 flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-xs font-medium capitalize transition-colors md:min-w-fit md:flex-row md:gap-3 md:px-4 md:text-sm",
                isActive
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden space-y-4 border-t border-sidebar-border p-6 md:block">
        <Link href={routes.services} className="text-sm text-lavender hover:text-white">
          Explorer ↗
        </Link>
        <p className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-lavender uppercase">
          <StarGlyph className="size-3" />
          Stellar Testnet
        </p>
      </div>
    </aside>
  );
}
