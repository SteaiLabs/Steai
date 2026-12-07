import { Environment, LogService } from '@/constants/app.constant';
import validateConfig from '@/utils/validate-config';
import { registerAs } from '@nestjs/config';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
} from 'class-validator';
import process from 'node:process';
import { AppConfig } from './app-config.type';

/** Shape and bounds of the APP_* and RATE_LIMIT_* variables. */
class EnvironmentVariablesValidator {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment;

  @IsString()
  @IsOptional()
  APP_NAME: string;

  @IsUrl({ require_tld: false })
  @IsOptional()
  APP_URL: string;

  @IsInt()
  @Min(0)
  @Max(65535)
  @IsOptional()
  APP_PORT: number;

  @IsInt()
  @Min(0)
  @Max(65535)
  @IsOptional()
  PORT: number;

  @IsBoolean()
  @IsOptional()
  APP_DEBUG: boolean;

  @IsString()
  @IsOptional()
  APP_LOG_LEVEL: string;

  @IsString()
  @IsEnum(LogService)
  @IsOptional()
  APP_LOG_SERVICE: string;

  @IsString()
  @Matches(
    /^(true|false|\*|([\w]+:\/\/)?([\w.-]+)(:[0-9]+)?)?(,([\w]+:\/\/)?([\w.-]+)(:[0-9]+)?)*$/,
  )
  @IsOptional()
  APP_CORS_ORIGIN: string;

  @IsInt()
  @Min(1000)
  @IsOptional()
  RATE_LIMIT_TTL: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  RATE_LIMIT_MAX: number;

  @IsInt()
  @Min(1000)
  @IsOptional()
  RATE_LIMIT_STRICT_TTL: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  RATE_LIMIT_STRICT_MAX: number;
}

/** First set variable among `names`, parsed as a base-10 integer, else `fallback`. */
function readInt(names: string[], fallback: number): number {
  const raw = names.map((name) => process.env[name]).find(Boolean);
  return raw ? parseInt(raw, 10) : fallback;
}

function getCorsOrigin(): AppConfig['corsOrigin'] {
  const corsOrigin = process.env.APP_CORS_ORIGIN;
  if (corsOrigin === 'true') return true;
  if (corsOrigin === '*') return '*';
  if (!corsOrigin || corsOrigin === 'false') return false;

  return corsOrigin.split(',').map((origin) => origin.trim());
}

export default registerAs<AppConfig>('app', () => {
  console.info(`Register AppConfig from environment variables`);
  validateConfig(process.env, EnvironmentVariablesValidator);

  const port = readInt(['APP_PORT', 'PORT'], 3000);

  return {
    nodeEnv: process.env.NODE_ENV || Environment.DEVELOPMENT,
    name: process.env.APP_NAME || 'app',
    url: process.env.APP_URL || `http://localhost:${port}`,
    port,
    debug: process.env.APP_DEBUG === 'true',
    apiPrefix: 'api',
    logLevel: process.env.APP_LOG_LEVEL || 'warn',
    logService: process.env.APP_LOG_SERVICE || LogService.CONSOLE,
    corsOrigin: getCorsOrigin(),
    rateLimitTtl: readInt(['RATE_LIMIT_TTL'], 60_000),
    rateLimitMax: readInt(['RATE_LIMIT_MAX'], 100),
    rateLimitStrictTtl: readInt(['RATE_LIMIT_STRICT_TTL'], 60_000),
    rateLimitStrictMax: readInt(['RATE_LIMIT_STRICT_MAX'], 10),
  };
});
