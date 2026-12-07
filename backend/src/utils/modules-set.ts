import { ApiModule } from '@/api/api.module';
import authConfig from '@/api/auth/config/auth.config';
import payoutConfig from '@/api/payout/config/payout.config';
import { BackgroundModule } from '@/background/background.module';
import appConfig from '@/config/app.config';
import { type AllConfigType } from '@/config/config.type';
import databaseConfig from '@/infra/database/config/database.config';
import { TypeOrmConfigService } from '@/infra/database/typeorm-config.service';
import redisConfig from '@/infra/redis/config/redis.config';
import stellarConfig from '@/infra/stellar/config/stellar.config';
import { StellarModule } from '@/infra/stellar/stellar.module';
import x402Config from '@/infra/x402/config/x402.config';
import { X402Module } from '@/infra/x402/x402.module';
import { BullModule } from '@nestjs/bullmq';
import { CacheModule } from '@nestjs/cache-manager';
import { type ModuleMetadata } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { redisStore } from 'cache-manager-ioredis-yet';
import { LoggerModule } from 'nestjs-pino';
import { DataSource, type DataSourceOptions } from 'typeorm';
import loggerFactory from './logger-factory';

type ModuleImports = NonNullable<ModuleMetadata['imports']>;
type ModuleImport = ModuleImports[number];

function createConfigModule(): ModuleImport {
  return ConfigModule.forRoot({
    isGlobal: true,
    load: [
      appConfig,
      databaseConfig,
      redisConfig,
      authConfig,
      stellarConfig,
      x402Config,
      payoutConfig,
    ],
    envFilePath: ['.env'],
  });
}

function createTypeOrmModule(): ModuleImport {
  return TypeOrmModule.forRootAsync({
    useClass: TypeOrmConfigService,
    dataSourceFactory: async (options: DataSourceOptions) => {
      if (!options) {
        throw new Error('Invalid options passed');
      }

      return new DataSource(options).initialize();
    },
  });
}

function createBullModule(): ModuleImport {
  return BullModule.forRootAsync({
    imports: [ConfigModule],
    useFactory: (configService: ConfigService<AllConfigType>) => {
      const redisPrefix = configService.get<string>('redis.prefix', {
        infer: true,
      });

      return {
        ...(redisPrefix ? { prefix: `${redisPrefix}:bull` } : {}),
        connection: {
          host: configService.getOrThrow('redis.host', {
            infer: true,
          }),
          port: configService.getOrThrow('redis.port', {
            infer: true,
          }),
          password: configService.getOrThrow('redis.password', {
            infer: true,
          }),
          tls: configService.get('redis.tlsEnabled', { infer: true }),
        },
      };
    },
    inject: [ConfigService],
  });
}

function createCacheModule(): ModuleImport {
  return CacheModule.registerAsync({
    imports: [ConfigModule],
    useFactory: async (configService: ConfigService<AllConfigType>) => {
      const redisPrefix = configService.get<string>('redis.prefix', {
        infer: true,
      });

      return {
        store: await redisStore({
          host: configService.getOrThrow('redis.host', {
            infer: true,
          }),
          port: configService.getOrThrow('redis.port', {
            infer: true,
          }),
          password: configService.getOrThrow('redis.password', {
            infer: true,
          }),
          tls: configService.get('redis.tlsEnabled', { infer: true }),
          ...(redisPrefix ? { keyPrefix: `${redisPrefix}:cache:` } : {}),
        }),
      };
    },
    isGlobal: true,
    inject: [ConfigService],
  });
}

function createLoggerModule(): ModuleImport {
  return LoggerModule.forRootAsync({
    imports: [ConfigModule],
    inject: [ConfigService],
    useFactory: loggerFactory,
  });
}

function createInfrastructureModules(): ModuleImports {
  return [
    createConfigModule(),
    createLoggerModule(),
    createTypeOrmModule(),
    createBullModule(),
    createCacheModule(),
    StellarModule,
    X402Module,
  ];
}

export function createApiModules(): ModuleImports {
  return createInfrastructureModules().concat([ApiModule]);
}

export function createBackgroundModules(): ModuleImports {
  return createInfrastructureModules().concat([BackgroundModule]);
}
