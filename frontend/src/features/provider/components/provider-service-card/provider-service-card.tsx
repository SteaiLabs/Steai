"use client";

import Link from "next/link";

import { LoaderCircle, Rocket } from "lucide-react";
import { toast } from "sonner";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";
import { formatAddress } from "@/lib/format-address";

import { ExplorerLink, StarGlyph } from "@/components/shared";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/ui";
import { ConfirmDeleteDialog } from "@/features/provider/components/confirm-delete-dialog/confirm-delete-dialog";
import { copyText } from "@/features/provider/helpers/copy-text";
import {
  useDeleteProviderService,
  usePublishProviderService
} from "@/features/provider/hooks/use-provider-services";
import type { ProviderService } from "@/features/provider/schemas/provider-service.schema";

const statusLabels: Record<number, string> = { 0: "Draft", 1: "Active", 2: "Paused" };

export function ProviderServiceCard({ service }: { service: ProviderService }) {
  const publish = usePublishProviderService();
  const remove = useDeleteProviderService();
  const pending = publish.isPending && publish.variables === service.id;
  const { callUrl } = service;
  const active = service.status === 1;
  return (
    <Card className="min-w-0 transition-colors hover:border-lavender/70">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>
              <h3 className="text-lg leading-snug tracking-tight break-words">{service.name}</h3>
            </CardTitle>
            <p className="mt-1 font-mono text-xs break-all text-muted-foreground">
              /{service.slug}
            </p>
          </div>
          <Badge variant={active ? "brand" : "secondary"}>
            {statusLabels[service.status] ?? "Unknown"}
          </Badge>
        </div>
        {service.category && (
          <Badge variant="outline" className="w-fit max-w-full break-all text-muted-foreground">
            {service.category}
          </Badge>
        )}
        {service.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {service.description}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="min-w-0 space-y-2 rounded-xl border border-lavender/40 bg-secondary/50 p-4 sm:col-span-2">
            <dt className="flex items-center gap-2 text-xs text-muted-foreground">
              <StarGlyph className="size-3.5" />
              Price + platform fee = agent total
            </dt>
            <dd className="text-base leading-relaxed break-words tabular-nums">
              {service.price} + {service.fee} ={" "}
              <strong className="font-semibold text-brand-link">{service.totalPrice} USDC</strong>
            </dd>
          </div>
          <div className="min-w-0 space-y-2 rounded-xl bg-muted/50 p-4 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Endpoint (POST)</dt>
            <dd className="font-mono text-xs leading-relaxed break-all">{service.endpointUrl}</dd>
          </div>
          <div className="space-y-2 rounded-xl bg-muted/50 p-4">
            <dt className="text-xs text-muted-foreground">Timeout</dt>
            <dd className="font-medium tabular-nums">{service.timeoutMs} ms</dd>
          </div>
          <div className="min-w-0 space-y-2 rounded-xl bg-muted/50 p-4">
            <dt className="text-xs text-muted-foreground">Payout wallet</dt>
            <dd className="break-all">
              <ExplorerLink type="account" id={service.payoutWallet}>
                {formatAddress(service.payoutWallet)}
              </ExplorerLink>
            </dd>
          </div>
          {active && callUrl && (
            <div className="min-w-0 space-y-2 sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Gateway URL (POST)</dt>
              <dd className="space-y-3">
                <code className="block rounded-xl bg-brand-deep p-4 text-xs leading-relaxed break-all text-primary-foreground">
                  {callUrl}
                </code>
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
        <div className="flex flex-wrap gap-2 border-t pt-5">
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
              variant="star"
              disabled={pending || remove.isPending}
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
          <ConfirmDeleteDialog
            target={service.name}
            description={`The slug /${service.slug} becomes available again. Past calls and earnings are kept.`}
            successMessage="Service deleted."
            disabled={pending}
            pending={remove.isPending}
            onConfirm={() => remove.mutateAsync(service.id)}
          />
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
