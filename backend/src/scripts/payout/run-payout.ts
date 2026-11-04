import 'reflect-metadata';

import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { PayoutService, type PayoutSummary } from '@/api/payout/payout.service';
import { atomicToDecimal } from '@/utils/stellar-amount';
import { getScriptLogLevel } from '../script-utils';

export function payoutSummaryText(summary: PayoutSummary): string {
  return [
    '# Payout run — stellar:testnet',
    `Status: ${summary.status}`,
    `Prepared: ${summary.prepared}; resumed: ${summary.resumed}; submission attempts: ${summary.submissionAttempts}; confirmed: ${summary.confirmed}; failed: ${summary.failed}.`,
    `New eligible: ${atomicToDecimal(summary.eligibleAmount)} USDC; unresolved reserved: ${atomicToDecimal(summary.pendingAmount)} USDC; confirmed this run: ${atomicToDecimal(summary.paidAmount)} USDC.`,
    `Reasons: ${summary.reasons.join(', ') || 'none'}.`,
    ...Object.entries(summary.skipped).map(
      ([reason, value]) =>
        `Skipped ${reason}: ${value.requests} requests, ${atomicToDecimal(value.amount)} USDC (not reserved).`,
    ),
    ...summary.batches.map(
      (batch) =>
        `Batch ${batch.id}: ${batch.outcome}${batch.txHash ? `; https://stellar.expert/explorer/testnet/tx/${batch.txHash}` : ''}`,
    ),
    'Pending/error is not proof of non-payment. Retry resumes the persisted envelope; never clear reservations manually.',
  ].join('\n');
}

export async function runPayout(args = process.argv.slice(2)): Promise<void> {
  let app: INestApplication | undefined;
  try {
    if (args.length) throw new Error('Usage: pnpm payout:run');
    const { PayoutScriptModule } = await import('./payout-script.module');
    app = await NestFactory.create(PayoutScriptModule, {
      logger: getScriptLogLevel(),
      abortOnError: false,
    });
    const summary = await app.get(PayoutService).run();
    console.log(payoutSummaryText(summary));
    if (summary.status === 'error') process.exitCode = 1;
  } catch {
    console.error(
      'Payout run failed. Usage: pnpm payout:run. Check configuration and database/RPC availability; reservations may remain pending.',
    );
    process.exitCode = 1;
  } finally {
    if (app) {
      try {
        await app.close();
      } catch {
        console.error('Payout application cleanup failed.');
        process.exitCode = 1;
      }
    }
  }
}

if (require.main === module) void runPayout();
