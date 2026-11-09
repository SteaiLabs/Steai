import { BadgeCheck, Layers3, Wallet } from "lucide-react";

import { StarGlyph } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/ui";

const steps = [
  {
    icon: Layers3,
    title: "List your API",
    description:
      "Sign in with a Stellar wallet, verify your domain, and define your endpoint, JSON formats, and USDC price."
  },
  {
    icon: Wallet,
    title: "Agent pays with x402",
    description:
      "The gateway requests payment over HTTP. The agent pays in USDC; the facilitator covers network fees, so the payer needs no XLM."
  },
  {
    icon: BadgeCheck,
    title: "Forward & settle on success",
    description: "The gateway signs the provider request and settles successful calls on Stellar."
  }
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-24 bg-background py-16 md:py-24">
      <div className="container max-w-6xl">
        <h2 className="max-w-xl text-3xl font-semibold tracking-tight md:text-4xl">
          From endpoint to paid request
        </h2>
        <div className="relative mt-10 grid gap-6 before:absolute before:top-12 before:right-8 before:left-8 before:hidden before:border-t before:border-dashed before:border-lavender md:grid-cols-3 md:before:block">
          {steps.map(({ icon: Icon, title, description }, index) => (
            <Card
              key={title}
              className="relative transition-shadow hover:border-brand/30 hover:shadow-lg hover:shadow-brand/5 motion-safe:transition-transform motion-safe:hover:-translate-y-1"
            >
              <CardHeader>
                <p className="mb-3 flex items-center justify-between text-sm text-muted-foreground">
                  <span className="flex items-center gap-2 font-mono text-brand-link">
                    <StarGlyph />0{index + 1}
                  </span>
                  <span className="rounded-xl bg-secondary p-3 text-brand-link">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                </p>
                <CardTitle>{title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm leading-relaxed text-muted-foreground">
                {description}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
