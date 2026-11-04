import { NestFactory } from '@nestjs/core';
import { writeFile } from 'node:fs/promises';

import { parseReconcileArgs, runReconcile } from './reconcile';

jest.mock('node:fs/promises', () => ({ writeFile: jest.fn() }));
jest.mock('@nestjs/core', () => ({ NestFactory: { create: jest.fn() } }));
jest.mock('./reconciliation-script.module', () => ({
  ReconciliationScriptModule: class {},
}));

describe('reconcile CLI', () => {
  const previousExitCode = process.exitCode;
  beforeEach(() => {
    jest.clearAllMocks();
    process.exitCode = undefined;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    process.exitCode = previousExitCode;
    jest.restoreAllMocks();
  });

  it('parses only optional space-separated --csv PATH', () => {
    expect(parseReconcileArgs([])).toEqual({});
    expect(parseReconcileArgs(['--csv', '/tmp/reconciliation.csv'])).toEqual({
      csv: '/tmp/reconciliation.csv',
    });
    for (const args of [
      ['--csv'],
      ['--csv=x'],
      ['--other'],
      ['--csv', '--flag'],
      ['--csv', 'a', '--csv', 'b'],
    ])
      expect(() => parseReconcileArgs(args)).toThrow('Usage:');
  });

  it('rejects malformed arguments before creating the application', async () => {
    await runReconcile(['--csv']);
    expect(NestFactory.create).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  it('runs without app.init, writes a private new CSV, prints Markdown, and closes', async () => {
    const report = {
      runId: 'id',
      completedAt: 'date',
      totals: {},
      counts: {},
      issues: [],
      records: [],
      coverage: { complete: true, databaseSnapshotAt: 'date' },
    };
    const app = {
      get: jest.fn(() => ({ run: jest.fn().mockResolvedValue(report) })),
      close: jest.fn(),
      init: jest.fn(),
    };
    jest.mocked(NestFactory.create).mockResolvedValue(app as never);
    await runReconcile(['--csv', '/tmp/reconciliation.csv']);
    expect(writeFile).toHaveBeenCalledWith(
      '/tmp/reconciliation.csv',
      expect.stringContaining('requestId'),
      { flag: 'wx', mode: 0o600 },
    );
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining('# Reconciliation'),
    );
    expect(app.init).not.toHaveBeenCalled();
    expect(app.close).toHaveBeenCalledTimes(1);
    expect(process.exitCode).toBeUndefined();
  });

  it('does not log raw failures and closes the app on error', async () => {
    const app = {
      get: jest.fn(() => ({
        run: jest.fn().mockRejectedValue(new Error('secret XDR credentials')),
      })),
      close: jest.fn().mockRejectedValue(new Error('secret close credentials')),
    };
    jest.mocked(NestFactory.create).mockResolvedValue(app as never);
    await runReconcile([]);
    expect(process.exitCode).toBe(1);
    expect(app.close).toHaveBeenCalled();
    expect(JSON.stringify(jest.mocked(console.error).mock.calls)).not.toContain(
      'secret',
    );
  });
});
