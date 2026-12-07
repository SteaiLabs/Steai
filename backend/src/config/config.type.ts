import type { AuthConfig } from '@/api/auth/config/auth-config.type';
import type { PayoutConfig } from '@/api/payout/config/payout.config';
import type { DatabaseConfig } from '@/infra/database/config/database-config.type';
import type { RedisConfig } from '@/infra/redis/config/redis-config.type';
import type { StellarConfig } from '@/infra/stellar/config/stellar-config.type';
import type { X402Config } from '@/infra/x402/config/x402-config.type';
import type { AppConfig } from './app-config.type';

export type AllConfigType = {
  app: AppConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  auth: AuthConfig;
  stellar: StellarConfig;
  x402: X402Config;
  payout: PayoutConfig;
};
