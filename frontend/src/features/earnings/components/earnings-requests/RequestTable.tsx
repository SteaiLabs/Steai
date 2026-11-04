import type { ReactElement } from "react";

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
} from "@/features/earnings/components/earnings-details/EarningsDetails";
import { earningsStatusLabel } from "@/features/earnings/helpers/earnings-status";
import type { EarningsRequest } from "@/features/earnings/schemas/earnings.schema";

export function RequestTable({ requests }: { requests: EarningsRequest[] }): ReactElement {
  return (
    <div
      role="region"
      aria-label="Request history table"
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-lg border focus-visible:ring-2 focus-visible:ring-ring [&>div]:overflow-visible"
    >
      <Table className="min-w-[64rem] table-fixed">
        <TableCaption className="sr-only">
          Provider requests, newest first. Amounts are request snapshots, not proof of settlement or
          payout.
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Service / request</TableHead>
            <TableHead scope="col">Amounts (USDC)</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Dates (UTC)</TableHead>
            <TableHead scope="col">Settlement</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableCell className="space-y-2 align-top break-words whitespace-normal">
                <p className="font-medium">{request.serviceName ?? "Service unavailable"}</p>
                <p className="font-mono text-xs break-all">{request.requestId}</p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <p>
                  Provider:{" "}
                  <span className="font-mono break-all tabular-nums">{request.providerAmount}</span>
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
                <Badge variant="outline">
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
                <p className="text-xs text-muted-foreground">
                  Collection hash or lookup hint, not a provider payout.
                </p>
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
