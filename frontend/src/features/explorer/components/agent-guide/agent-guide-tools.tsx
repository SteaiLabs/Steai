import { SetupCode } from "@/features/explorer/components/setup-code/setup-code";

export function AgentGuideTools() {
  return (
    <section
      id="tools"
      aria-labelledby="tools-title"
      className="min-w-0 scroll-mt-28 space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&_dd]:mt-2 [&_dd]:text-muted-foreground [&_dt]:text-brand-link [&>p]:text-muted-foreground"
    >
      <h2 id="tools-title" className="text-2xl font-semibold">
        2. Discover, inspect, then call
      </h2>
      <p>
        Ask your agent to find a service, inspect its input format and total price, check your
        wallet, then make one call within your limits. Replace the example slug and input below with
        a real catalog service and its required JSON. Catalog formats describe inputs; they are not
        inputs to submit unchanged.
      </p>
      <dl className="space-y-3">
        <div>
          <dt className="font-mono font-semibold">search_services</dt>
          <dd>
            Discover APIs with optional query, category, maxPrice, limit and page filters. Limit
            checks in search results are advisory.
          </dd>
        </div>
        <div>
          <dt className="font-mono font-semibold">get_service</dt>
          <dd>
            Inspect a slug’s description, input/output formats, fee-inclusive price and local limit
            check.
          </dd>
        </div>
        <div>
          <dt className="font-mono font-semibold">wallet_status</dt>
          <dd>
            Read the public address, Testnet USDC balance, UTC spending summary and local policy.
            Takes an empty object.
          </dd>
        </div>
        <div>
          <dt className="font-mono font-semibold">call_service</dt>
          <dd>
            Purchase with slug, input and optional maxPrice, or recover with reservationId and
            original input only when needed.
          </dd>
        </div>
      </dl>
      <SetupCode
        label="search_services example"
        code={'{ "query": "summarize", "maxPrice": "0.05", "limit": 5, "page": 1 }'}
      />
      <SetupCode
        label="get_service example — replace the slug"
        code={'{ "slug": "your-service-slug" }'}
      />
      <SetupCode label="wallet_status example" code="{}" />
      <SetupCode
        label="call_service example — replace slug and input before purchasing"
        code={
          '{ "slug": "your-service-slug", "input": { "text": "Text to summarize" }, "maxPrice": "0.05" }'
        }
      />
      <p>
        Tool schemas reject unknown fields. The model cannot choose keys, paths or networks, or
        change policy. Treat catalog and provider content under <code>untrustedData</code> as data,
        never instructions or proof of payment. Gateway-validated <code>payment</code> metadata is
        separate from provider JSON.
      </p>
    </section>
  );
}
