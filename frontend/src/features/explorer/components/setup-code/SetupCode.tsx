"use client";

import { Button } from "@/ui";
import { copyText } from "@/features/provider/helpers/copy-text";

export function SetupCode({ label, code }: { label: string; code: string }) {
  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border border-sidebar-border bg-brand-deep text-sidebar-foreground"
      aria-label={label}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sidebar-border px-4 py-3">
        <h3 className="text-sm font-medium">{label}</h3>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-lavender hover:bg-sidebar-accent hover:text-white"
          aria-label={`Copy ${label}`}
          onClick={() => void copyText(code, label)}
        >
          Copy
        </Button>
      </div>
      <pre
        tabIndex={0}
        aria-label={label}
        className="max-h-96 overflow-auto p-5 text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-lavender focus-visible:outline-none"
      >
        <code>{code}</code>
      </pre>
    </section>
  );
}
