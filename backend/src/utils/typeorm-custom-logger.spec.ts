import TypeOrmCustomLogger from './typeorm-custom-logger';

describe('payment ledger SQL redaction', () => {
  it.each(['service_request', 'payout', 'payout_batch', 'reconciliation_run'])(
    'redacts %s queries, slow queries and error row details',
    (table) => {
      const sink = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
      const logger = new TypeOrmCustomLogger(sink as never, 'all');
      const query = `UPDATE "${table}" SET "response_body" = $1`;
      logger.logQuery(query, ['private-result']);
      logger.logQuerySlow(250, query, ['encoded-payment-response']);
      logger.logQueryError('Failing row contains signed-xdr', query, [
        'result-token-hash',
      ]);
      const output = JSON.stringify([
        sink.log.mock.calls,
        sink.warn.mock.calls,
        sink.error.mock.calls,
      ]);
      for (const secret of [
        'private-result',
        'encoded-payment-response',
        'signed-xdr',
        'result-token-hash',
      ])
        expect(output).not.toContain(secret);
      expect(output).toContain('redacted');
    },
  );
  it('preserves non-payment logging and respects disabled query logging', () => {
    const sink = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    new TypeOrmCustomLogger(sink as never, 'all').logQuery('SELECT 1', [1]);
    expect(sink.log).toHaveBeenCalledWith('query: SELECT 1 -- PARAMETERS: [1]');
    sink.log.mockClear();
    new TypeOrmCustomLogger(sink as never, false).logQuery(
      'SELECT * FROM service_request',
    );
    expect(sink.log).not.toHaveBeenCalled();
  });
});
