import 'reflect-metadata';

import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { writeFile } from 'node:fs/promises';

import {
  reconciliationCsv,
  reconciliationMarkdown,
} from '@/api/payout/reconciliation-report';
import { ReconciliationService } from '@/api/payout/reconciliation.service';
import { getScriptLogLevel } from '../script-utils';

export function parseReconcileArgs(args: string[]): { csv?: string } {
  if (args.length === 0) return {};
  if (
    args.length === 2 &&
    args[0] === '--csv' &&
    args[1].trim() &&
    !args[1].startsWith('--')
  )
    return { csv: args[1] };
  throw new Error('Usage: pnpm reconcile:run [--csv PATH]');
}

export async function runReconcile(
  args = process.argv.slice(2),
): Promise<void> {
  let app: INestApplication | undefined;
  try {
    const options = parseReconcileArgs(args);
    // Parse before loading configuration or connecting to anything.
    const { ReconciliationScriptModule } =
      await import('./reconciliation-script.module');
    app = await NestFactory.create(ReconciliationScriptModule, {
      logger: getScriptLogLevel(),
      abortOnError: false,
    });
    const report = await app.get(ReconciliationService).run();
    if (options.csv) {
      // Do not overwrite existing files or follow an existing symlink. Restrict
      // permissions because this export includes payer addresses and amounts.
      await writeFile(options.csv, reconciliationCsv(report.records), {
        flag: 'wx',
        mode: 0o600,
      });
    }
    console.log(reconciliationMarkdown(report));
  } catch {
    console.error(
      'Reconciliation failed. Usage: pnpm reconcile:run [--csv PATH]. Check configuration, database/RPC availability, and a new writable CSV path.',
    );
    process.exitCode = 1;
  } finally {
    if (app) {
      try {
        await app.close();
      } catch {
        console.error('Reconciliation application cleanup failed.');
        process.exitCode = 1;
      }
    }
  }
}

if (require.main === module) void runReconcile();
