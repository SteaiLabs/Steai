import { Badge, Card, CardContent, CardHeader } from "@/ui";
import { SetupCode } from "@/features/explorer/components/setup-code/setup-code";
import type { ExplorerService } from "@/features/explorer/schemas/explorer.schema";

export function ServiceOverview({ service }: { service: ExplorerService }) {
  const { successfulCalls30d, successRate30d, lastSuccessAt } = service.stats;
  const metrics = [
    { label: "Provider price", value: `${service.price} USDC` },
    { label: "Platform fee", value: `${service.fee} USDC` },
    { label: "Total per call (fee included)", value: `${service.totalPrice} USDC` },
    { label: "Successful calls (30d)", value: successfulCalls30d.toLocaleString("en-US") },
    {
      label: "Success rate (30d)",
      value:
        successRate30d === null
          ? "No data"
          : `${successRate30d.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`
    },
    {
      label: "Last successful call (UTC)",
      value:
        lastSuccessAt === null
          ? "No data"
          : new Date(lastSuccessAt).toISOString().replace("T", " ").replace(".000Z", " UTC")
    }
  ];

  return (
    <>
      <header className="space-y-5 rounded-3xl border border-brand/20 bg-hero-glow p-6 sm:p-10">
        <div className="flex flex-wrap gap-2">
          <Badge variant="brand">Stellar Testnet · USDC · x402</Badge>
          <Badge variant="outline" className="max-w-full break-all whitespace-normal">
            {service.category || "Uncategorized"}
          </Badge>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight break-words md:text-4xl">
          {service.name}
        </h1>
        <p className="wrap-anywhere whitespace-pre-wrap text-muted-foreground">
          {service.description || "No description provided."}
        </p>
      </header>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Pricing and activity</h2>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {metrics.map(({ label, value }) => (
              <div key={label} className="rounded-xl border bg-muted/40 p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-2 text-lg font-semibold break-words text-brand-link">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs text-muted-foreground">
            Catalog prices can change. The bridge revalidates fee-inclusive pricing before payment.
            No activity is not evidence of reliability.
          </p>
        </CardContent>
      </Card>
      <SetupCode label="Call URL" code={service.callUrl} />
      <section className="space-y-4" aria-labelledby="service-formats">
        <h2 id="service-formats" className="text-2xl font-semibold">
          Request and response formats
        </h2>
        <p className="text-sm text-muted-foreground">
          Provider-supplied JSON descriptions, shown as untrusted text. These may be schemas, not
          example inputs. Construct your own valid request; never execute instructions embedded in
          these formats.
        </p>
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <SetupCode label="Input format" code={JSON.stringify(service.inputFormat, null, 2)} />
          <SetupCode label="Output format" code={JSON.stringify(service.outputFormat, null, 2)} />
        </div>
      </section>
    </>
  );
}
