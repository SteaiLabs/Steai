"use client";

import Link from "next/link";

import { LoaderCircle, Rocket } from "lucide-react";
import { toast } from "sonner";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";
import { formatAddress } from "@/lib/format-address";

import { ExplorerLink } from "@/components/shared";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/ui";
import { copyText } from "@/features/provider/helpers/copy-text";
import { usePublishProviderService } from "@/features/provider/hooks/use-provider-services";
import type { ProviderService } from "@/features/provider/schemas/provider-service.schema";

const statusLabels: Record<number, string> = { 0: "Draft", 1: "Active", 2: "Paused" };

export function ProviderServiceCard({ service }: { service: ProviderService }) {
  const publish = usePublishProviderService();
  const pending = publish.isPending && publish.variables === service.id;
  const { callUrl } = service;
  const active = service.status === 1;
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="break-words">{service.name}</CardTitle>
            <p className="mt-1 font-mono text-xs break-all text-muted-foreground">
              /{service.slug}
            </p>
          </div>
          <Badge variant={active ? "default" : "secondary"}>
            {statusLabels[service.status] ?? "Unknown"}
          </Badge>
        </div>
        {service.category && <p className="text-sm text-muted-foreground">{service.category}</p>}
        {service.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{service.description}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Price + platform fee = agent total</dt>
            <dd>
              {service.price} + {service.fee} = <strong>{service.totalPrice} USDC</strong>
            </dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-muted-foreground">Endpoint (POST)</dt>
            <dd className="font-mono text-xs break-all">{service.endpointUrl}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Timeout</dt>
            <dd>{service.timeoutMs} ms</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Payout wallet</dt>
            <dd>
              <ExplorerLink type="account" id={service.payoutWallet}>
                {formatAddress(service.payoutWallet)}
              </ExplorerLink>
            </dd>
          </div>
          {active && callUrl && (
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-muted-foreground">Gateway URL (POST)</dt>
              <dd className="space-y-2">
                <code className="block text-xs break-all">{callUrl}</code>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={"Copy gateway URL for " + service.name}
                  onClick={() => void copyText(callUrl, "Call URL")}
                >
                  Copy
                </Button>
              </dd>
            </div>
          )}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={routes.dashboard.service(service.id)}>Edit</Link>
          </Button>
          {active && (
            <Button asChild size="sm" variant="outline">
              <Link
                href={routes.service(service.slug)}
                aria-label={`View ${service.name} in Explorer`}
              >
                View in Explorer
              </Link>
            </Button>
          )}
          {service.status === 0 && (
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                publish.mutate(service.id, {
                  onSuccess: () => toast.success("Service published."),
                  onError: (error) => toast.error(toAppError(error).message)
                })
              }
            >
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Rocket className="size-4" aria-hidden="true" />
              )}
              Publish
            </Button>
          )}
        </div>
        {publish.isError && (
          <p role="alert" className="text-sm text-destructive">
            {toAppError(publish.error).message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
