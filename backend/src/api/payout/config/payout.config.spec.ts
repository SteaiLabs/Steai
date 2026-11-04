import { Keypair, Networks } from '@stellar/stellar-sdk';

import { loadPayoutConfig } from './payout.config';

describe('payout config', () => {
  const key = Keypair.random();
  const enabled = {
    PAYOUT_ENABLED: 'true',
    TREASURY_SECRET_KEY: key.secret(),
    GATEWAY_TREASURY_ADDRESS: key.publicKey(),
    STELLAR_NETWORK: 'TESTNET',
    STELLAR_NETWORK_PASSPHRASE: Networks.TESTNET,
  };

  it('is opt-in with demo defaults', () => {
    expect(loadPayoutConfig({})).toMatchObject({
      enabled: false,
      intervalMs: 300000,
      thresholdAmount: '500000',
      minAmount: '1',
      maxOpsPerTx: 100,
      reconcileIntervalMs: 600000,
      settlementRecoveryIntervalMs: 60000,
    });
    expect(loadPayoutConfig({ PAYOUT_ENABLED: 'false' }).enabled).toBe(false);
    expect(loadPayoutConfig(enabled).enabled).toBe(true);
  });

  it('converts decimal configuration to atomic values consumed by the payout worker', () => {
    const config = loadPayoutConfig({
      PAYOUT_THRESHOLD_AMOUNT: '1.2345678',
      PAYOUT_MIN_AMOUNT: '0.01',
    });
    expect(BigInt(config.thresholdAmount)).toBe(12345678n);
    expect(BigInt(config.minAmount)).toBe(100000n);
  });

  it.each([
    { PAYOUT_ENABLED: 'yes' },
    { PAYOUT_INTERVAL_MS: '0' },
    { PAYOUT_MAX_OPS_PER_TX: '101' },
    { PAYOUT_MIN_AMOUNT: '-1' },
    { PAYOUT_THRESHOLD_AMOUNT: '0.00000001' },
    { RECONCILE_INTERVAL_MS: 'NaN' },
  ])('rejects invalid limits %j', (env) => {
    expect(() => loadPayoutConfig(env)).toThrow();
  });

  it('requires a matching secret without exposing it', () => {
    expect(() => loadPayoutConfig({ PAYOUT_ENABLED: 'true' })).toThrow(
      'valid Stellar secret',
    );
    expect(() =>
      loadPayoutConfig({
        ...enabled,
        GATEWAY_TREASURY_ADDRESS: Keypair.random().publicKey(),
      }),
    ).toThrow('must match');
    const secret = 'invalid-sensitive-value';
    try {
      loadPayoutConfig({ TREASURY_SECRET_KEY: secret });
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it.each([
    { STELLAR_NETWORK: 'PUBLIC' },
    { STELLAR_NETWORK_PASSPHRASE: Networks.PUBLIC },
    { X402_NETWORK: 'stellar:pubnet' },
  ])('blocks non-testnet payouts %j', (env) => {
    expect(() => loadPayoutConfig({ ...enabled, ...env })).toThrow('testnet');
  });
});
