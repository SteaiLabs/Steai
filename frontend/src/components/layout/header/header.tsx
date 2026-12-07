import Link from "next/link";

import { Menu } from "lucide-react";

import { routes } from "@/config/routes";

import { HeaderNav } from "@/components/layout/header/header-nav";
import { BrandLogo, ThemeSwitcher } from "@/components/shared";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/ui";
import { UserMenu } from "@/features/auth";

export const Header = () => {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-xl">
      <div className="container flex h-20 max-w-6xl items-center gap-3">
        <Link href={routes.home} aria-label="Steai home" className="rounded-lg">
          <BrandLogo />
        </Link>
        <HeaderNav />
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <div className="hidden lg:block">
            <ThemeSwitcher />
          </div>
          <Button asChild className="hidden lg:inline-flex">
            <Link href={routes.dashboard.services}>Provider Portal</Link>
          </Button>
          <UserMenu variant="compact" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon-lg"
                className="size-11 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="size-5" aria-hidden="true" />
                <span className="sr-only">Open navigation menu</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 lg:hidden">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <BrandLogo size="sm" />
                </DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link href={routes.services}>Explorer</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.agentsGuide}>For agents</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.providersGuide}>For providers</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.architecture}>Architecture</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.dashboard.services}>Provider Portal</Link>
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Appearance</DropdownMenuLabel>
                <div className="px-2 py-1.5">
                  <ThemeSwitcher />
                </div>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
