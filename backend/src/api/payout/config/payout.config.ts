import { registerAs } from '@nestjs/config';
import { Keypair, Networks } from '@stellar/stellar-sdk';

import { decimalToAtomic } from '@/utils/stellar-amount';

export type PayoutConfig = {
  enabled: boolean;
  intervalMs: number;
  /** Atomic USDC units; environment inputs use decimal USDC. */
  thresholdAmount: string;
  minAmount: string;
  maxOpsPerTx: number;
  reconcileIntervalMs: number;
  settlementRecoveryIntervalMs: number;
  treasurySecretKey?: string;
};

// Validate without passing secrets to validation errors or logging the env object.
export function loadPayoutConfig(env: NodeJS.ProcessEnv): PayoutConfig {
  const flag = env.PAYOUT_ENABLED ?? 'false';
  if (flag !== 'true' && flag !== 'false') {
    throw new Error('PAYOUT_ENABLED must be true or false');
  }
  const enabled = flag === 'true';
  const secret = env.TREASURY_SECRET_KEY || undefined;
  if (enabled || secret) {
    let publicKey: string;
    try {
      publicKey = Keypair.fromSecret(secret ?? '').publicKey();
    } catch {
      throw new Error('TREASURY_SECRET_KEY must be a valid Stellar secret');
    }
    if (publicKey !== env.GATEWAY_TREASURY_ADDRESS) {
      throw new Error(
        'TREASURY_SECRET_KEY must match GATEWAY_TREASURY_ADDRESS',
      );
    }
  }
  if (
    enabled &&
    (env.STELLAR_NETWORK !== 'TESTNET' ||
      env.STELLAR_NETWORK_PASSPHRASE !== Networks.TESTNET ||
      (env.X402_NETWORK ?? 'stellar:testnet') !== 'stellar:testnet')
  ) {
    throw new Error('Payouts are restricted to Stellar testnet');
  }
  return {
    enabled,
    intervalMs: integer(env, 'PAYOUT_INTERVAL_MS', 300_000),
    thresholdAmount: amount(env, 'PAYOUT_THRESHOLD_AMOUNT', '0.05'),
    minAmount: amount(env, 'PAYOUT_MIN_AMOUNT', '0.0000001'),
    maxOpsPerTx: integer(env, 'PAYOUT_MAX_OPS_PER_TX', 100, 100),
    reconcileIntervalMs: integer(env, 'RECONCILE_INTERVAL_MS', 600_000),
    settlementRecoveryIntervalMs: integer(
      env,
      'SETTLEMENT_RECOVERY_INTERVAL_MS',
      60_000,
    ),
    treasurySecretKey: secret,
  };
}

function integer(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  max = 2_147_483_647,
): number {
  const raw = env[key];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${key} must be a positive integer no greater than ${max}`);
  }
  return value;
}

function amount(env: NodeJS.ProcessEnv, key: string, fallback: string): string {
  const value = env[key] ?? fallback;
  try {
    const atomic = decimalToAtomic(value);
    if (BigInt(atomic) <= 0n) throw new Error();
    return atomic;
  } catch {
    throw new Error(
      `${key} must be a positive decimal with at most seven decimal places`,
    );
  }
}

export default registerAs<PayoutConfig>('payout', () =>
  loadPayoutConfig(process.env),
);
