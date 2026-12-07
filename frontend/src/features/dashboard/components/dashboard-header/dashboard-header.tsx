import Link from "next/link";

import { routes } from "@/config/routes";

import { BrandLogo, ThemeSwitcher } from "@/components/shared";
import { UserMenu } from "@/features/auth";

export function DashboardHeader() {
  return (
    <header className="sticky top-0 z-10 flex h-20 items-center justify-between gap-3 border-b bg-background/90 px-4 backdrop-blur-xl md:px-8">
      <Link href={routes.home} aria-label="Steai home" className="md:hidden">
        <BrandLogo size="sm" />
      </Link>
      <div className="hidden text-xs font-semibold tracking-widest text-muted-foreground uppercase md:block">
        Provider Portal
      </div>
      <div className="flex items-center gap-2">
        <ThemeSwitcher />
        <UserMenu />
      </div>
    </header>
  );
}
