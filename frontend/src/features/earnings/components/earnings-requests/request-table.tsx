import type { ReactElement } from "react";

import { InfoTip } from "@/components/shared";
import {
  Badge,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/ui";
import {
  EarningsDate,
  EarningsTransaction
} from "@/features/earnings/components/earnings-details/earnings-details";
import { earningsStatusLabel } from "@/features/earnings/helpers/earnings-status";
import type { EarningsRequest } from "@/features/earnings/schemas/earnings.schema";

export function RequestTable({ requests }: { requests: EarningsRequest[] }): ReactElement {
  return (
    <div
      role="region"
      aria-label="Request history table"
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-xl border border-border/80 bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&>div]:overflow-visible"
    >
      <Table className="min-w-[64rem] table-fixed leading-relaxed">
        <TableCaption className="sr-only">
          Provider requests, newest first. Amounts are request snapshots, not proof of settlement or
          payout.
        </TableCaption>
        <TableHeader className="bg-muted/70">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col">Service / request</TableHead>
            <TableHead scope="col">Amounts (USDC)</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Dates (UTC)</TableHead>
            <TableHead scope="col">
              <span className="inline-flex items-center gap-1">
                Settlement
                <InfoTip label="Settlement">
                  Settled = collected from the agent, not paid out to you. The link is a collection
                  lookup, not a payout.
                </InfoTip>
              </span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id} className="hover:bg-secondary/40">
              <TableCell className="space-y-2 align-top break-words whitespace-normal">
                <p className="font-semibold">{request.serviceName ?? "Service unavailable"}</p>
                <p className="font-mono text-xs break-all">{request.requestId}</p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <p>
                  Provider:{" "}
                  <span className="font-mono font-semibold break-all text-brand-link tabular-nums">
                    {request.providerAmount}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Fee: <span className="font-mono break-all tabular-nums">{request.feeAmount}</span>
                </p>
                <p className="text-muted-foreground">
                  Total:{" "}
                  <span className="font-mono break-all tabular-nums">{request.totalAmount}</span>
                </p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <Badge variant="outline" className="bg-secondary/40">
                  {earningsStatusLabel("earnings", request.earningsStatus)}
                </Badge>
                <p>Request: {earningsStatusLabel("request", request.status)}</p>
                <p>
                  Reconciliation:{" "}
                  {earningsStatusLabel("reconciliation", request.reconciliationStatus)}
                </p>
              </TableCell>
              <TableCell className="space-y-2 align-top text-xs whitespace-normal">
                <p>
                  Created: <EarningsDate value={request.createdAt} />
                </p>
                <p>
                  Settled: <EarningsDate value={request.settledAt} />
                </p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <EarningsTransaction
                  hash={request.txHash}
                  network="stellar:testnet"
                  label="Collection lookup"
                />
                {request.payoutId && (
                  <p className="text-xs break-all text-muted-foreground">
                    Payout item: {request.payoutId}
                  </p>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
