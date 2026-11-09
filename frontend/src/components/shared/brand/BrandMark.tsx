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
        d="M18 52V31a14 14 0 0 1 28 0v21M13 52H51"
        fill="none"
        className="stroke-white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M32 25Q33.3 33.7 42 35Q33.3 36.3 32 45Q30.7 36.3 22 35Q30.7 33.7 32 25Z"
        fill={`url(#${id}-star)`}
      />
      <path
        d="M49 8Q49.6 12.4 54 13Q49.6 13.6 49 18Q48.4 13.6 44 13Q48.4 12.4 49 8Z"
        className="fill-star-soft"
      />
      <circle cx="18" cy="31" r="3" className="fill-lavender" />
      <circle cx="46" cy="31" r="3" className="fill-lavender" />
    </svg>
  );
}
