"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { routes } from "@/config/routes";

import { cn } from "@/lib/utils";

const links = [
  { href: routes.services, label: "Explorer" },
  { href: routes.agentsGuide, label: "For agents" },
  { href: routes.providersGuide, label: "For providers" },
  { href: routes.architecture, label: "Architecture" }
];

export function HeaderNav(): ReactElement {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary navigation"
      className="hidden items-center gap-0.5 rounded-full border bg-muted/60 p-1 lg:flex"
    >
      {links.map(({ href, label }) => {
        const active =
          !href.includes("#") && (pathname === href || pathname.startsWith(href + "/"));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
