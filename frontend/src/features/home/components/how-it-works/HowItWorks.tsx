import { BadgeCheck, Layers3, Wallet } from "lucide-react";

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
    description:
      "The gateway signs the provider request and settles successful calls to its treasury. The demo script prints a Stellar Expert transaction link. Provider payouts follow in Week 2."
  }
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 border-t bg-muted/30 py-16">
      <div className="container mx-auto max-w-5xl px-4">
        <h2 className="text-2xl font-semibold tracking-tight">From endpoint to paid request</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, description }, index) => (
            <Card key={title}>
              <CardHeader>
                <p className="mb-3 flex items-center justify-between text-sm text-muted-foreground">
                  <span>0{index + 1}</span>
                  <Icon className="size-5" aria-hidden="true" />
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
