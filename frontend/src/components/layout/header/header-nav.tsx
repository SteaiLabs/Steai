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
    <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:ml-auto lg:flex">
      {links.map(({ href, label }) => {
        const active =
          !href.includes("#") && (pathname === href || pathname.startsWith(href + "/"));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-medium transition-colors hover:bg-accent",
              active
                ? "bg-secondary text-brand-link"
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
