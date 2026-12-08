import type { ReactElement } from "react";

import { cn } from "@/lib/utils";

import { StarGlyph } from "@/components/shared";

const exchange = [
  {
    direction: "agent → gateway",
    status: "POST",
    tone: "request",
    line: "/v1/gateway/services/image-caption/call",
    detail: "No account, no API key"
  },
  {
    direction: "gateway → agent",
    status: "402",
    tone: "challenge",
    line: "PAYMENT-REQUIRED · 0.01 USDC",
    detail: "Price quoted by the provider, network stellar:testnet"
  },
  {
    direction: "agent → gateway",
    status: "POST",
    tone: "request",
    line: "PAYMENT-SIGNATURE · signed auth entry",
    detail: "The facilitator pays the network fee"
  },
  {
    direction: "gateway → agent",
    status: "200",
    tone: "settled",
    line: "PAYMENT-RESPONSE · tx settled",
    detail: "Provider answered, the payment settles on Stellar"
  }
] as const;

const toneClasses = {
  request: "bg-white/10 text-white/80",
  challenge: "bg-lavender/20 text-lavender",
  settled: "bg-star/20 text-star"
} as const;

/** Decorative x402 request/response trace for the landing hero. */
export function RequestTrace(): ReactElement {
  return (
    <figure className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-3 -z-10 rounded-2xl bg-brand-gradient opacity-20 blur-2xl"
      />
      <div className="overflow-hidden rounded-xl border border-brand-deep bg-brand-deep text-white shadow-2xl shadow-brand/20 dark:border-white/10">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 font-mono text-xs">
          <span className="text-white/60">x402 · request trace</span>
          <span className="inline-flex items-center gap-2 text-star">
            <span className="size-1.5 rounded-full bg-star motion-safe:animate-pulse" />
            stellar:testnet
          </span>
        </div>
        <ol className="space-y-5 px-5 py-6">
          {exchange.map(({ direction, status, tone, line, detail }) => (
            <li key={line} className="grid grid-cols-[3.25rem_1fr] gap-3">
              <span
                className={cn(
                  "h-fit rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold",
                  toneClasses[tone]
                )}
              >
                {status}
              </span>
              <div className="min-w-0 space-y-1">
                <p className="font-mono text-[10px] tracking-widest text-white/40 uppercase">
                  {direction}
                </p>
                <p className="font-mono text-[13px] break-all text-white/90">{line}</p>
                <p className="text-xs text-white/55">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-2 border-t border-white/10 bg-white/5 px-5 py-3 text-xs text-white/70">
          <StarGlyph className="size-3.5" />
          Charged only when the provider call succeeds
        </div>
      </div>
      <figcaption className="sr-only">
        An agent calls a paid service, receives an HTTP 402 price quote, retries with a signed USDC
        payment, and gets the result once the payment settles on Stellar.
      </figcaption>
    </figure>
  );
}
