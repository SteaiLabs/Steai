import { Environment } from '@/constants/app.constant';
import { ConfigService } from '@nestjs/config';
import {
  HealthCheckService,
  HttpHealthIndicator,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';

type Indicator = () => unknown;

describe('HealthController', () => {
  const settings: Record<string, string> = {};
  const config = { get: jest.fn((key: string) => settings[key]) };
  const health = {
    check: jest.fn(async (indicators: Indicator[]) => {
      await Promise.all(indicators.map((indicator) => indicator()));
      return { status: 'ok', info: {}, error: {}, details: {} };
    }),
  };
  const db = { pingCheck: jest.fn() };
  const http = { pingCheck: jest.fn() };
  let controller: HealthController;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: ConfigService, useValue: config },
        { provide: HealthCheckService, useValue: health },
        { provide: TypeOrmHealthIndicator, useValue: db },
        { provide: HttpHealthIndicator, useValue: http },
      ],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    settings['app.url'] = 'http://localhost:3004';
  });

  it('only pings the database outside development', async () => {
    settings['app.nodeEnv'] = Environment.PRODUCTION;

    await expect(controller.check()).resolves.toMatchObject({ status: 'ok' });

    expect(db.pingCheck).toHaveBeenCalledWith('database');
    expect(http.pingCheck).not.toHaveBeenCalled();
  });

  it('also checks the API over HTTP in development', async () => {
    settings['app.nodeEnv'] = Environment.DEVELOPMENT;

    await controller.check();

    expect(health.check).toHaveBeenCalledTimes(1);
    expect(db.pingCheck).toHaveBeenCalledWith('database');
    expect(http.pingCheck).toHaveBeenCalledWith(
      'api-docs',
      'http://localhost:3004/api-docs',
    );
  });
});
