import { NestFactory } from '@nestjs/core';

import type { PayoutSummary } from '@/api/payout/payout.service';
import { payoutSummaryText, runPayout } from './run-payout';

jest.mock('@nestjs/core', () => ({ NestFactory: { create: jest.fn() } }));
jest.mock('./payout-script.module', () => ({ PayoutScriptModule: class {} }));

const summary: PayoutSummary = {
  status: 'disabled',
  prepared: 0,
  resumed: 0,
  confirmed: 0,
  failed: 0,
  submissionAttempts: 0,
  eligibleAmount: '0',
  pendingAmount: '0',
  paidAmount: '0',
  skipped: {},
  reasons: [],
  batches: [],
};

describe('payout CLI', () => {
  const exitCode = process.exitCode;
  beforeEach(() => {
    jest.clearAllMocks();
    process.exitCode = undefined;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    process.exitCode = exitCode;
    jest.restoreAllMocks();
  });

  it('rejects arguments before bootstrap (manual trigger only)', async () => {
    await runPayout(['--force']);
    expect(NestFactory.create).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  it('prints a safe operational summary without app.init and closes the app', async () => {
    const app = {
      get: jest.fn(() => ({ run: jest.fn().mockResolvedValue(summary) })),
      close: jest.fn(),
      init: jest.fn(),
    };
    jest.mocked(NestFactory.create).mockResolvedValue(app as never);
    await runPayout([]);
    expect(app.init).not.toHaveBeenCalled();
    expect(app.close).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining('Status: disabled'),
    );
    expect(process.exitCode).toBeUndefined();
  });

  it('uses explicit allowlisted fields and distinguishes unknown outcome from not-paid', () => {
    const text = payoutSummaryText({
      ...summary,
      status: 'pending',
      pendingAmount: '100000',
      envelopeXdr: 'private-xdr',
      treasurySecretKey: 'private-key',
      resultTokenHash: 'private-token',
    } as PayoutSummary);
    expect(text).not.toContain('private-');
    expect(text).toContain('0.0100000 USDC');
    expect(text).toContain('not proof of non-payment');
  });

  it('sanitizes errors and cleanup failures while setting exitCode', async () => {
    const app = {
      get: jest.fn(() => ({
        run: jest.fn().mockRejectedValue(new Error('secret XDR credentials')),
      })),
      close: jest.fn().mockRejectedValue(new Error('secret cleanup')),
    };
    jest.mocked(NestFactory.create).mockResolvedValue(app as never);
    await runPayout([]);
    expect(process.exitCode).toBe(1);
    expect(app.close).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(jest.mocked(console.error).mock.calls)).not.toContain(
      'secret',
    );
  });
});
