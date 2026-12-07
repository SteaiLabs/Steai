import { registerAs } from '@nestjs/config';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { IsStellarAddress } from '@/common/decorators/validators/is-stellar-address.decorator';
import validateConfig from '@/utils/validate-config';
import type { X402Config, X402Network } from './x402-config.type';

class EnvironmentVariablesValidator {
  @IsString()
  @Matches(/^stellar:(testnet|pubnet)$/)
  @IsOptional()
  X402_NETWORK?: X402Network;

  @IsUrl({ require_protocol: true, require_tld: false })
  @IsOptional()
  X402_FACILITATOR_URL?: string;

  @IsString()
  @IsOptional()
  X402_FACILITATOR_API_KEY?: string;

  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  @IsOptional()
  X402_FACILITATOR_TIMEOUT_MS?: number;

  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  @IsOptional()
  GATEWAY_SETTLE_TIMEOUT_MS?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  GATEWAY_MAX_CONCURRENT_PER_PAYER?: number;

  @IsStellarAddress()
  @IsOptional()
  GATEWAY_TREASURY_ADDRESS?: string;

  @IsString()
  @IsOptional()
  GATEWAY_SIGNING_SECRET?: string;

  @IsInt()
  @Min(0)
  @Max(10_000)
  @IsOptional()
  PLATFORM_FEE_BPS?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  GATEWAY_MAX_RESPONSE_BYTES?: number;

  @IsBoolean()
  @IsOptional()
  GATEWAY_ALLOW_INSECURE_PROVIDER_URLS?: boolean;
}

export default registerAs<X402Config>('x402', () => {
  const config = validateConfig(process.env, EnvironmentVariablesValidator);

  return {
    network: config.X402_NETWORK || 'stellar:testnet',
    facilitatorUrl:
      config.X402_FACILITATOR_URL ||
      'https://channels.openzeppelin.com/x402/testnet',
    facilitatorApiKey: config.X402_FACILITATOR_API_KEY,
    facilitatorTimeoutMs: config.X402_FACILITATOR_TIMEOUT_MS ?? 30_000,
    settleTimeoutMs: config.GATEWAY_SETTLE_TIMEOUT_MS ?? 35_000,
    maxConcurrentPerPayer: config.GATEWAY_MAX_CONCURRENT_PER_PAYER ?? 3,
    gatewayTreasuryAddress: config.GATEWAY_TREASURY_ADDRESS,
    gatewaySigningSecret: config.GATEWAY_SIGNING_SECRET,
    platformFeeBps: config.PLATFORM_FEE_BPS ?? 1_000,
    maxResponseBytes: config.GATEWAY_MAX_RESPONSE_BYTES ?? 1_048_576,
    allowInsecureProviderUrls:
      config.GATEWAY_ALLOW_INSECURE_PROVIDER_URLS ?? false,
  };
});
