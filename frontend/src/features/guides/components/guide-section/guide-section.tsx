import type { ReactNode } from "react";

/** Card-styled, anchor-addressable section shared by the long-form guides. */
export function GuideSection({
  id,
  title,
  children
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="min-w-0 scroll-mt-28 space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&_dd]:mt-2 [&_dd]:text-muted-foreground [&_dt]:font-semibold [&_li]:text-muted-foreground [&>p]:text-muted-foreground"
    >
      <h2 id={`${id}-title`} className="text-2xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function GuideNav({ label, items }: { label: string; items: [string, string][] }) {
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap gap-2 rounded-2xl border bg-card p-3 lg:sticky lg:top-28 lg:flex-col"
    >
      {items.map(([id, text]) => (
        <a
          key={id}
          className="rounded-xl px-3 py-2.5 font-medium text-brand-link transition-colors hover:bg-accent"
          href={"#" + id}
        >
          {text}
        </a>
      ))}
    </nav>
  );
}
