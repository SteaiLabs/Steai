"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { StarGlyph } from "@/components/shared";
import { Badge, Button, Card, CardContent, CardHeader } from "@/ui";
import type { ExplorerService } from "@/features/explorer/schemas/explorer.schema";
import { copyText } from "@/features/provider/helpers/copy-text";

export function ServiceCard({ service }: { service: ExplorerService }) {
  const { successfulCalls30d, successRate30d } = service.stats;

  return (
    <Card className="h-full min-w-0 transition-shadow hover:border-brand/35 hover:shadow-lg hover:shadow-brand/5 motion-safe:transition-transform motion-safe:hover:-translate-y-1">
      <CardHeader>
        <Badge variant="brand" className="max-w-full break-all whitespace-normal">
          {service.category || "Uncategorized"}
        </Badge>
        <h2 className="text-lg font-semibold break-words">
          <Link
            href={routes.service(service.slug)}
            prefetch={false}
            className="rounded-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {service.name}
          </Link>
        </h2>
        <p className="line-clamp-3 min-h-15 text-sm break-words text-muted-foreground">
          {service.description || "No description provided."}
        </p>
      </CardHeader>
      <CardContent className="mt-auto space-y-5">
        <dl className="space-y-4">
          <div>
            <dt className="text-xs text-muted-foreground">Per call · platform fee included</dt>
            <dd className="text-2xl font-semibold tracking-tight break-all text-brand-link">
              {service.totalPrice} USDC
            </dd>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/70 p-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Successful calls (30d)</dt>
              <dd className="mt-1 font-medium">{successfulCalls30d.toLocaleString("en-US")}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 text-muted-foreground">
                <StarGlyph className="size-3" />
                Success rate (30d)
              </dt>
              <dd className="mt-1 font-medium">
                {successRate30d === null
                  ? "No data"
                  : `${successRate30d.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`}
              </dd>
            </div>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link
              href={routes.service(service.slug)}
              prefetch={false}
              aria-label={`View ${service.name}`}
            >
              View service
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={`Copy call URL for ${service.name}`}
            onClick={() => void copyText(service.callUrl, "Call URL")}
          >
            Copy call URL
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
