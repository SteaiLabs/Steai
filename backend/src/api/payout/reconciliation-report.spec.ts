import {
  reconciliationCsv,
  reconciliationMarkdown,
  type PaymentRecord,
  type ReconciliationReport,
} from './reconciliation-report';

const record: PaymentRecord = {
  requestId: 'request-1',
  service: 'service-1',
  payer: 'GACCOUNT',
  providerAmount: '100000',
  feeAmount: '10000',
  totalAmount: '110000',
  status: 'SETTLED',
  transaction: 'https://stellar.expert/tx/hash',
  payoutTransaction: '',
  reconciliation: 'MATCHED',
  snapshotSource: 'LEGACY_INFERRED',
};

describe('reconciliation export', () => {
  it('exports only allowlisted columns, with exact decimal USDC and RFC CSV escaping', () => {
    const csv = reconciliationCsv([
      {
        ...record,
        requestId: 'a,"b"\nc',
        responseBody: 'secret-body',
        envelopeXdr: 'secret-xdr',
        resultTokenHash: 'secret-token',
      } as PaymentRecord,
    ]);
    expect(csv).toContain('"a,""b""\nc"');
    expect(csv).toContain('"0.0100000","0.0010000","0.0110000"');
    expect(csv).toContain('"LEGACY_INFERRED"');
    expect(csv).not.toContain('secret-');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it.each([
    '=HYPERLINK("evil")',
    '+1',
    '-1',
    '@SUM(1)',
    ' \t=1',
    '\n+1',
    '\r@1',
  ])('mitigates spreadsheet formula injection %j', (requestId) => {
    const csv = reconciliationCsv([{ ...record, requestId }]);
    expect(csv.split('\r\n')[1].startsWith('"\'')).toBe(true);
  });

  it('keeps integer precision above the safe JS integer limit', () => {
    expect(
      reconciliationCsv([{ ...record, totalAmount: '9007199254740993' }]),
    ).toContain('900719925.4740993');
  });

  it('does not render untrusted identifiers or evidence in the Markdown summary, and labels unknowns explicitly', () => {
    const report: ReconciliationReport = {
      runId: 'run-id',
      completedAt: '2026-11-03T00:00:00.000Z',
      counts: { matched: 1, uncertainSettlements: 1, legacySnapshots: 1 },
      totals: {
        received: '110000',
        fees: '10000',
        paid: '0',
        unpaidLiabilities: '100000',
        reservedLiabilities: '0',
        uncertainSettlementAmount: '110000',
      },
      issues: [
        { kind: 'request', id: '<unsafe>', reason: 'settlement_unknown' },
      ],
      coverage: {
        databaseSnapshotAt: '2026-11-03T00:00:00.000Z',
        complete: false,
      },
      records: [record],
    };
    const markdown = reconciliationMarkdown(report);
    expect(markdown).toContain('INCOMPLETE');
    expect(markdown).toContain('| Observed treasury balance | unknown |');
    expect(markdown).toContain('not an atomic cross-system snapshot');
    expect(markdown).toContain('Surplus alone is not a mismatch');
    expect(markdown).not.toContain('<unsafe>');
    expect(markdown).not.toContain('GACCOUNT');
  });
});
