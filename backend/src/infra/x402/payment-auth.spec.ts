import { ConfigService } from '@nestjs/config';
import { Asset, Networks } from '@stellar/stellar-sdk';
import type { SettleResponse } from '@x402/core/types';

import type { AllConfigType } from '@/config/config.type';
import {
  contractId,
  otherKey,
  payerKey,
  paymentFixture,
  treasuryKey,
} from '@/infra/stellar/__fixtures__/payment';
import { ownsPaymentAuth } from '@/infra/stellar/payment-auth';
import { SettlementTimeoutError, X402Service } from './x402.service';

function service() {
  return new X402Service(
    {
      getOrThrow: () => ({
        network: 'stellar:testnet',
        gatewayTreasuryAddress: treasuryKey.publicKey(),
        settleTimeoutMs: 500,
      }),
    } as unknown as ConfigService<AllConfigType>,
    {
      usdcContractId: contractId,
      networkPassphrase: Networks.TESTNET,
    } as never,
  );
}

describe('X402Service payment authorization', () => {
  it.each([false, true])(
    'extracts signed transfer metadata (v2=%s)',
    async (v2) => {
      const fixture = await paymentFixture({ v2 });
      const auth = service().extractPaymentAuth(fixture.payload);
      expect(auth).toMatchObject({
        payer: payerKey.publicKey(),
        nonce: '123',
        expirationLedger: 200,
        amount: '110000',
        payTo: treasuryKey.publicKey(),
        network: 'stellar:testnet',
      });
      expect(auth.signedAuthDigest).toMatch(/^[a-f0-9]{64}$/);
      expect(ownsPaymentAuth(auth.signedAuthDigest, auth)).toBe(true);
    },
  );

  it('does not let nonce knowledge grant replay ownership', async () => {
    const first = service().extractPaymentAuth(
      (await paymentFixture()).payload,
    );
    const changed = service().extractPaymentAuth(
      (await paymentFixture({ expirationLedger: 201 })).payload,
    );
    expect(changed.paymentHash).toBe(first.paymentHash);
    expect(ownsPaymentAuth(first.signedAuthDigest, changed)).toBe(false);
    expect(ownsPaymentAuth(null, first)).toBe(false);
    expect(first.paymentHash).not.toBe(
      service().extractPaymentAuth(
        (await paymentFixture({ payer: otherKey })).payload,
      ).paymentHash,
    );
  });

  it.each([
    { operationAmount: 1n },
    { credentialPayer: otherKey.publicKey() },
    { signatureNetwork: Networks.PUBLIC },
    { amount: 0n },
    { amount: -1n },
    { subInvocation: true },
    { payTo: otherKey.publicKey() },
    {
      contractId: new Asset('OTHER', otherKey.publicKey()).contractId(
        Networks.TESTNET,
      ),
    },
  ])('rejects invalid/mismatched full envelopes', async (options) => {
    const fixture = await paymentFixture(options);
    expect(() => service().extractPaymentAuth(fixture.payload)).toThrow(
      'Invalid exact Stellar payment authorization',
    );
  });

  it('rejects malformed envelopes and mismatched requirements without leaking payload', async () => {
    const { payload } = await paymentFixture();
    expect(() =>
      service().extractPaymentAuth({
        ...payload,
        payload: { transaction: 'sensitive-malformed-xdr' },
      }),
    ).toThrow(/^Invalid exact Stellar payment authorization$/);
    expect(() =>
      service().extractPaymentAuth({
        ...payload,
        accepted: { ...payload.accepted, network: 'stellar:pubnet' },
      }),
    ).toThrow();
    expect(() =>
      service().extractPaymentAuth({
        ...payload,
        accepted: { ...payload.accepted, amount: '1' },
      }),
    ).toThrow();
  });
});

describe('settlement deadlines', () => {
  afterEach(() => jest.useRealTimers());
  it('throws an explicitly unknown result and cleans the timer', async () => {
    jest.useFakeTimers();
    const instance = service();
    const { payload } = await paymentFixture();
    const settlement = jest.fn(
      () => new Promise<SettleResponse>(() => undefined),
    );
    Object.assign(instance, {
      available: true,
      server: { settlePayment: settlement },
    });
    const pending = instance.settlePayment(payload, payload.accepted);
    const assertion = expect(pending).rejects.toBeInstanceOf(
      SettlementTimeoutError,
    );
    await jest.advanceTimersByTimeAsync(500);
    await assertion;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('returns definitive facilitator results and propagates ambiguous exceptions', async () => {
    const instance = service();
    const { payload } = await paymentFixture();
    const settlePayment = jest.fn().mockResolvedValue({ success: false });
    Object.assign(instance, { available: true, server: { settlePayment } });
    await expect(
      instance.settlePayment(payload, payload.accepted),
    ).resolves.toEqual({ success: false });
    settlePayment.mockRejectedValue(new Error('timeout'));
    await expect(
      instance.settlePayment(payload, payload.accepted),
    ).rejects.toThrow('timeout');
  });
});
