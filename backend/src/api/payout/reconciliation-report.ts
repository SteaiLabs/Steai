import { atomicToDecimal } from '@/utils/stellar-amount';

export type ReconciliationIssue = {
  kind: 'request' | 'batch' | 'treasury';
  id?: string;
  reason: string;
};

/** Explicit export allowlist. Never spread entities into reports. */
export type PaymentRecord = {
  requestId: string;
  service: string;
  payer: string;
  providerAmount: string;
  feeAmount: string;
  totalAmount: string;
  status: string;
  transaction: string;
  payoutTransaction: string;
  reconciliation: string;
  snapshotSource: string;
};

export type ReconciliationReport = {
  runId: string;
  completedAt: string;
  counts: Record<string, number>;
  totals: Record<string, string>;
  issues: ReconciliationIssue[];
  coverage: {
    databaseSnapshotAt: string;
    balanceLedger?: number;
    complete: boolean;
  };
  records: PaymentRecord[];
};

export function reconciliationMarkdown(report: ReconciliationReport): string {
  const labels: Record<string, string> = {
    received: 'Confirmed received',
    fees: 'Platform fees',
    paid: 'Confirmed paid out',
    unpaidLiabilities: 'Unpaid provider liabilities (includes reservations)',
    reservedLiabilities: 'Reserved provider liabilities',
    uncertainSettlementAmount:
      'Uncertain settlement amount (not assumed received)',
    unverifiedSettledAmount:
      'Unverified settled amount (excluded from received)',
    unverifiedPayoutAmount:
      'Unverified confirmed payout amount (excluded from paid)',
    treasuryBalance: 'Observed treasury balance',
    surplus:
      'Surplus above provider liabilities (fees / unrelated deposits / snapshot timing)',
    indeterminateShortfall: 'Potential deficit awaiting payout confirmation',
    shortfall: 'Provider liability shortfall not explained by pending payouts',
  };
  return [
    '# Reconciliation — stellar:testnet',
    '',
    `Run: ${report.runId}`,
    `Completed: ${report.completedAt}`,
    `Coverage: **${report.coverage.complete ? 'complete' : 'INCOMPLETE — inspect unresolved records'}**`,
    `Database snapshot: ${report.coverage.databaseSnapshotAt}; balance ledger: ${report.coverage.balanceLedger ?? 'unavailable'}.`,
    'Database and chain observations are not an atomic cross-system snapshot. Surplus alone is not a mismatch.',
    'Totals include known, valid integer amounts only. Invalid/unverified records make coverage incomplete; they are not evidence of zero liability. Legacy provider snapshots are explicitly inferred, not historical ownership proof.',
    '',
    '| Amount | USDC |',
    '| --- | ---: |',
    ...Object.entries(labels).map(
      ([key, label]) =>
        `| ${label} | ${report.totals[key] === undefined ? 'unknown' : atomicToDecimal(report.totals[key])} |`,
    ),
    '',
    '| Count | Value |',
    '| --- | ---: |',
    ...Object.entries(report.counts).map(
      ([key, value]) => `| ${key} | ${value} |`,
    ),
    '',
    `Issues: ${report.issues.length}. Payment records contain no provider results, capabilities, or signed evidence.`,
    '',
  ].join('\n');
}

export function reconciliationCsv(records: PaymentRecord[]): string {
  const columns: (keyof PaymentRecord)[] = [
    'requestId',
    'service',
    'payer',
    'providerAmount',
    'feeAmount',
    'totalAmount',
    'status',
    'transaction',
    'payoutTransaction',
    'reconciliation',
    'snapshotSource',
  ];
  const amounts = new Set(['providerAmount', 'feeAmount', 'totalAmount']);
  return (
    [
      columns.map(csvCell).join(','),
      ...records.map((record) =>
        columns
          .map((key) => {
            const value = record[key];
            return csvCell(
              amounts.has(key) && /^\d+$/.test(value)
                ? atomicToDecimal(value)
                : value,
            );
          })
          .join(','),
      ),
    ].join('\r\n') + '\r\n'
  );
}

function csvCell(value: string): string {
  let text = String(value ?? '').replace(/\0/g, '');
  // Quoting prevents delimiter/newline injection, not spreadsheet formulas.
  const first = Array.from(text).find(
    (char) => char.charCodeAt(0) > 32 && !/\s/u.test(char),
  );
  if ((first && '=+-@'.includes(first)) || /^[\t\r\n]/.test(text))
    text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
