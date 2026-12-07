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
import { earningsStatusLabel, isPaidPayout } from "@/features/earnings/helpers/earnings-status";
import type { EarningsPayout } from "@/features/earnings/schemas/earnings.schema";

export function PayoutTable({ payouts }: { payouts: EarningsPayout[] }): ReactElement {
  return (
    <div
      role="region"
      aria-label="Payout history table"
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-xl border border-border/80 bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&>div]:overflow-visible"
    >
      <Table className="min-w-[64rem] table-fixed leading-relaxed">
        <TableCaption className="sr-only">
          Provider payout attempts, newest first. Amounts are planned, not necessarily paid.
        </TableCaption>
        <TableHeader className="bg-muted/70">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col">Payout / wallet</TableHead>
            <TableHead scope="col">Planned USDC</TableHead>
            <TableHead scope="col">
              <span className="inline-flex items-center gap-1">
                Status
                <InfoTip label="Payout status">
                  Only Paid rows are confirmed payments. Don&apos;t add pending, failed or retried
                  amounts together as income.
                </InfoTip>
              </span>
            </TableHead>
            <TableHead scope="col">Dates (UTC)</TableHead>
            <TableHead scope="col">
              <span className="inline-flex items-center gap-1">
                Transaction
                <InfoTip label="Transaction">A hash alone is not proof of payment.</InfoTip>
              </span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {payouts.map((payout) => (
            <TableRow key={payout.id} className="hover:bg-secondary/40">
              <TableCell className="space-y-1.5 align-top whitespace-normal">
                <p className="font-mono text-xs break-all">{payout.id}</p>
                <p className="font-mono text-xs break-all text-muted-foreground">
                  {payout.payoutWallet}
                </p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <p className="font-mono font-semibold break-all text-brand-link tabular-nums">
                  {payout.amount}
                </p>
                <p className="text-muted-foreground">{payout.requestCount} requests</p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <Badge variant={isPaidPayout(payout) ? "brand" : "outline"}>
                  {isPaidPayout(payout) ? "Paid" : earningsStatusLabel("payout", payout.status)}
                </Badge>
                {payout.batch ? (
                  <>
                    <p>Batch: {earningsStatusLabel("batch", payout.batch.status)}</p>
                    <p>
                      Reconciliation:{" "}
                      {earningsStatusLabel("reconciliation", payout.batch.reconciliationStatus)}
                    </p>
                    <p className="text-muted-foreground">
                      Trigger: {earningsStatusLabel("trigger", payout.batch.trigger)}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">Batch unavailable</p>
                )}
              </TableCell>
              <TableCell className="space-y-2 align-top text-xs whitespace-normal">
                <p>
                  Created: <EarningsDate value={payout.createdAt} />
                </p>
                <p>
                  Submitted: <EarningsDate value={payout.batch?.submittedAt ?? null} />
                </p>
                <p>
                  Confirmed: <EarningsDate value={payout.batch?.confirmedAt ?? null} />
                </p>
              </TableCell>
              <TableCell className="space-y-2 align-top whitespace-normal">
                <EarningsTransaction
                  hash={payout.batch?.txHash ?? null}
                  network={payout.batch?.network ?? null}
                  label="Payout transaction"
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
