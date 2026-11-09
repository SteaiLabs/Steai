"use client";

import { Button } from "@/ui";
import { copyText } from "@/features/provider/helpers/copy-text";

export function SetupCode({ label, code }: { label: string; code: string }) {
  return (
    <section className="min-w-0 space-y-2" aria-label={label}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{label}</h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={`Copy ${label}`}
          onClick={() => void copyText(code, label)}
        >
          Copy
        </Button>
      </div>
      <pre
        tabIndex={0}
        aria-label={label}
        className="max-h-96 overflow-auto rounded-lg border bg-muted p-4 text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <code>{code}</code>
      </pre>
    </section>
  );
}
