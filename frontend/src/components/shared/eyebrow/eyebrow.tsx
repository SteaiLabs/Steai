import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/utils";

import { StarGlyph } from "@/components/shared/star-glyph/star-glyph";

export function Eyebrow({
  children = "STELLAR TESTNET · USDC · x402",
  className
}: {
  children?: ReactNode;
  className?: string;
}): ReactElement {
  return (
    <p
      className={cn(
        "inline-flex max-w-full items-center gap-2 rounded-full border border-brand/15 bg-card/80 px-3 py-1.5 text-[10px] font-semibold tracking-widest text-brand-link sm:text-xs",
        className
      )}
    >
      <StarGlyph className="size-3" />
      {children}
    </p>
  );
}
