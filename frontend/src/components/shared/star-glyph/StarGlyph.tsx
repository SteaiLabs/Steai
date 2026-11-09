import type { ReactElement } from "react";

import { cn } from "@/lib/utils";

export function StarGlyph({ className }: { className?: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
      className={cn("size-4 shrink-0 fill-star", className)}
    >
      <path d="M12 0Q13.56 10.44 24 12Q13.56 13.56 12 24Q10.44 13.56 0 12Q10.44 10.44 12 0Z" />
    </svg>
  );
}
