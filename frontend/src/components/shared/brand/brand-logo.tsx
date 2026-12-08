import type { ReactElement } from "react";

import { cn } from "@/lib/utils";

import { BrandMark } from "@/components/shared/brand/brand-mark";

const sizes = {
  sm: { mark: "size-8", text: "text-xl" },
  md: { mark: "size-10", text: "text-2xl" },
  lg: { mark: "size-14", text: "text-4xl" }
} as const;

export function BrandLogo({
  size = "md",
  showWordmark = true,
  className
}: {
  size?: keyof typeof sizes;
  showWordmark?: boolean;
  className?: string;
}): ReactElement {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2.5 text-foreground", className)}>
      <BrandMark className={sizes[size].mark} />
      <span
        className={cn(
          "font-display font-bold tracking-[-0.04em] lowercase",
          sizes[size].text,
          !showWordmark && "sr-only"
        )}
      >
        steai
        <span className="text-star" aria-hidden="true">
          .
        </span>
      </span>
    </span>
  );
}
