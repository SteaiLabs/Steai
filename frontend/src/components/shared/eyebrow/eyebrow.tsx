import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/utils";

import { StarGlyph } from "@/components/shared/star-glyph/star-glyph";

export function Eyebrow({
  children = "stellar:testnet · USDC · x402",
  className
}: {
  children?: ReactNode;
  className?: string;
}): ReactElement {
  return (
    <p
      className={cn(
        "inline-flex max-w-full items-center gap-2 rounded-md border border-l-2 border-l-star bg-card/80 px-3 py-1.5 font-mono text-[11px] font-medium tracking-wide text-brand-link sm:text-xs",
        className
      )}
    >
      <StarGlyph className="size-3" />
      {children}
    </p>
  );
}
