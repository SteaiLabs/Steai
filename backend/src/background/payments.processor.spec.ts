import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job } from 'bullmq';

import { ApiModule } from '@/api/api.module';
import { PayoutTrigger } from '@/api/payout/entities/payout-batch.entity';
import { PayoutService } from '@/api/payout/payout.service';
import { BackgroundModule } from './background.module';
import { PaymentsSchedulerService } from './payments-scheduler.service';
import { PAYMENT_JOB, PAYMENTS_QUEUE } from './payments.constants';
import { PaymentsProcessor } from './payments.processor';

function setup(enabled = true) {
  const recovery = {
    run: jest.fn().mockResolvedValue({ privateResult: 'secret' }),
  };
  const reconciliation = {
    run: jest.fn().mockResolvedValue({
      records: [{ payer: 'private-wallet' }],
      proof: 'secret-XDR',
    }),
  };
  const payout = {
    run: jest
      .fn()
      .mockResolvedValue({ status: 'complete', envelopeXdr: 'secret-XDR' }),
  };
  const config = new ConfigService({ payout: { enabled } });
  const processor = new PaymentsProcessor(
    recovery as never,
    reconciliation as never,
    payout as never,
    config as never,
  );
  return { processor, recovery, reconciliation, payout };
}
const job = (name: string) =>
  ({ name, data: { secret: 'never-read-job-data' } }) as Job;

describe('PaymentsProcessor', () => {
  it('registers a single-concurrency worker with bounded stalled recovery', () => {
    expect(
      Reflect.getMetadata('bullmq:processor_metadata', PaymentsProcessor),
    ).toEqual({ name: PAYMENTS_QUEUE });
    expect(
      Reflect.getMetadata('bullmq:worker_metadata', PaymentsProcessor),
    ).toMatchObject({ concurrency: 1, maxStalledCount: 1 });
    expect(Reflect.getMetadata('providers', BackgroundModule)).toEqual([
      PaymentsProcessor,
      PaymentsSchedulerService,
    ]);
  });

  it.each([PAYMENT_JOB.RECOVERY, PAYMENT_JOB.RECONCILE])(
    'runs %s even with payouts disabled and drops reports/proofs from return values',
    async (name) => {
      const s = setup(false);
      expect(await s.processor.process(job(name))).toEqual({
        status: 'completed',
      });
      expect(
        name === PAYMENT_JOB.RECOVERY ? s.recovery.run : s.reconciliation.run,
      ).toHaveBeenCalledTimes(1);
      expect(s.payout.run).not.toHaveBeenCalled();
    },
  );

  it.each([
    [PAYMENT_JOB.THRESHOLD, PayoutTrigger.THRESHOLD],
    [PAYMENT_JOB.SCHEDULE, PayoutTrigger.SCHEDULE],
  ])('dispatches %s to the correct trigger', async (name, trigger) => {
    const s = setup();
    expect(await s.processor.process(job(name as string))).toEqual({
      status: 'completed',
    });
    expect(s.payout.run).toHaveBeenCalledWith(trigger);
  });

  it.each([PAYMENT_JOB.THRESHOLD, PAYMENT_JOB.SCHEDULE])(
    'skips leftover queued %s jobs after payout is disabled',
    async (name) => {
      const s = setup(false);
      expect(await s.processor.process(job(name))).toEqual({
        status: 'disabled',
      });
      expect(s.payout.run).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['pending', 'pending'],
    ['busy', 'skipped'],
    ['skipped', 'skipped'],
    ['disabled', 'disabled'],
  ])('does not turn %s into a retry storm', async (status, expected) => {
    const s = setup();
    s.payout.run.mockResolvedValue({ status, privateResult: 'secret' });
    expect(await s.processor.process(job(PAYMENT_JOB.SCHEDULE))).toEqual({
      status: expected,
    });
  });

  it.each([PAYMENT_JOB.RECOVERY, PAYMENT_JOB.RECONCILE, PAYMENT_JOB.SCHEDULE])(
    'sanitizes thrown %s failures before BullMQ persists them',
    async (name) => {
      const s = setup();
      s.recovery.run.mockRejectedValue(new Error('secret SQL response_body'));
      s.reconciliation.run.mockRejectedValue(new Error('secret signed XDR'));
      s.payout.run.mockRejectedValue(new Error('secret treasury key'));
      try {
        await s.processor.process(job(name));
        throw new Error('Expected job error');
      } catch (error) {
        expect((error as Error).message).toBe('Payments job failed');
        expect((error as Error).cause).toBeUndefined();
        expect((error as Error).stack).not.toContain('secret');
      }
    },
  );

  it('retries sanitized operational errors while rejecting unsupported job names without echoing them', async () => {
    const s = setup();
    s.payout.run.mockResolvedValue({
      status: 'error',
      reasons: ['private-error'],
    });
    await expect(
      s.processor.process(job(PAYMENT_JOB.SCHEDULE)),
    ).rejects.toThrow('Payments job failed');
    await expect(
      s.processor.process(job('secret-payload')),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    await expect(s.processor.process(job('secret-payload'))).rejects.toThrow(
      'Unsupported payments job',
    );
  });

  it('drains active jobs before application connection shutdown', async () => {
    const s = setup();
    let complete!: () => void;
    const close = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    Object.defineProperty(s.processor, 'worker', { value: { close } });
    let drained = false;
    const result = s.processor.beforeApplicationShutdown().then(() => {
      drained = true;
    });
    await Promise.resolve();
    expect(close).toHaveBeenCalledWith();
    expect(drained).toBe(false);
    complete();
    await result;
    expect(drained).toBe(true);
  });

  it('does not log job data, exceptions, or proof bodies in worker events/cleanup', async () => {
    const s = setup();
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    Object.defineProperty(s.processor, 'worker', {
      value: {
        close: jest.fn().mockRejectedValue(new Error('secret shutdown')),
      },
    });
    s.processor.onWorkerError();
    s.processor.onFailed();
    await s.processor.beforeApplicationShutdown();
    expect(
      JSON.stringify([...error.mock.calls, ...warn.mock.calls]),
    ).not.toContain('secret');
    error.mockRestore();
    warn.mockRestore();
  });

  it('does not expose any payout executor/processor/scheduler in the API module graph', () => {
    const visited = new Set<unknown>();
    const providers: unknown[] = [];
    const visit = (reference: any) => {
      if (!reference || visited.has(reference)) return;
      visited.add(reference);
      const module = reference.module ?? reference;
      providers.push(
        ...(Reflect.getMetadata('providers', module) ?? []),
        ...(reference.providers ?? []),
      );
      for (const child of [
        ...(Reflect.getMetadata('imports', module) ?? []),
        ...(reference.imports ?? []),
      ])
        visit(child);
    };
    visit(ApiModule);
    expect(providers).not.toContain(PaymentsProcessor);
    expect(providers).not.toContain(PaymentsSchedulerService);
    expect(providers).not.toContain(PayoutService);
  });
});
