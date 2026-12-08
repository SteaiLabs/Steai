"use client";

import { useId, type ReactElement } from "react";

import { cn } from "@/lib/utils";

export function BrandMark({
  className,
  title
}: {
  className?: string;
  title?: string;
}): ReactElement {
  const id = useId();
  return (
    <svg
      viewBox="0 0 64 64"
      width="64"
      height="64"
      className={cn("shrink-0 rounded-[22%]", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-labelledby={title ? `${id}-title` : undefined}
      focusable="false"
    >
      {title && <title id={`${id}-title`}>{title}</title>}
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="[stop-color:var(--brand-start)]" />
          <stop offset="1" className="[stop-color:var(--brand-deep)]" />
        </linearGradient>
        <linearGradient id={`${id}-star`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="[stop-color:var(--star-soft)]" />
          <stop offset="1" className="[stop-color:var(--star)]" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill={`url(#${id}-bg)`} />
      <path
        d="M21 19L10 32L21 45M43 19L54 32L43 45"
        fill="none"
        className="stroke-white"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 21Q33.4 30.6 43 32Q33.4 33.4 32 43Q30.6 33.4 21 32Q30.6 30.6 32 21Z"
        fill={`url(#${id}-star)`}
      />
    </svg>
  );
}
