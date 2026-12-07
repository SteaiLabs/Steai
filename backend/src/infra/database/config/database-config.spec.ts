import type { DatabaseConfig } from './database-config.type';
import databaseConfig from './database.config';

type Case = [env: string, value: string | undefined, expected: unknown];

const load = async () => (await databaseConfig()) as DatabaseConfig;

describe('database config', () => {
  const originalEnv = process.env;

  beforeAll(() => {
    for (const level of ['warn', 'error', 'info'] as const) {
      jest.spyOn(console, level).mockImplementation();
    }
  });
  beforeEach(() => {
    process.env = { ...originalEnv };
  });
  afterAll(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  const setEnv = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };

  describe.each<[keyof DatabaseConfig, string]>([
    ['type', 'DATABASE_TYPE'],
    ['host', 'DATABASE_HOST'],
    ['name', 'DATABASE_NAME'],
    ['username', 'DATABASE_USERNAME'],
    ['password', 'DATABASE_PASSWORD'],
  ])('required string %s', (field, env) => {
    it(`reads ${env}, including an empty value`, async () => {
      setEnv(env, 'value');
      expect((await load())[field]).toBe('value');
      setEnv(env, '');
      expect((await load())[field]).toBe('');
    });

    it(`fails when ${env} is unset`, async () => {
      setEnv(env, undefined);
      await expect(async () => load()).rejects.toThrow();
    });
  });

  describe.each<[keyof DatabaseConfig, string]>([
    ['ca', 'DATABASE_CA'],
    ['key', 'DATABASE_KEY'],
    ['cert', 'DATABASE_CERT'],
  ])('optional TLS material %s', (field, env) => {
    it.each<[string | undefined, string | undefined]>([
      ['pem', 'pem'],
      ['', ''],
      [undefined, undefined],
    ])(`${env}=%p gives %p`, async (value, expected) => {
      setEnv(env, value);
      expect((await load())[field]).toBe(expected);
    });
  });

  describe.each<[keyof DatabaseConfig, string]>([
    ['logging', 'DATABASE_LOGGING'],
    ['synchronize', 'DATABASE_SYNCHRONIZE'],
    ['sslEnabled', 'DATABASE_SSL_ENABLED'],
    ['rejectUnauthorized', 'DATABASE_REJECT_UNAUTHORIZED'],
  ])('flag %s', (field, env) => {
    it.each<[string | undefined, boolean]>([
      ['true', true],
      ['', false],
      [undefined, false],
      ['invalid', false],
    ])(`${env}=%p gives %p`, async (value, expected) => {
      setEnv(env, value);
      expect((await load())[field]).toBe(expected);
    });
  });

  it.each<Case>([
    ['DATABASE_PORT', '5432', 5432],
    ['DATABASE_PORT', '', 5432],
    ['DATABASE_MAX_CONNECTIONS', '10', 10],
    ['DATABASE_MAX_CONNECTIONS', undefined, 100],
  ])('parses %s=%p as %p', async (env, value, expected) => {
    setEnv(env, value);
    const config = await load();
    expect(env === 'DATABASE_PORT' ? config.port : config.maxConnections).toBe(
      expected,
    );
  });

  it.each<[string, string | undefined]>([
    ['DATABASE_PORT', undefined],
    ['DATABASE_PORT', 'invalid'],
    ['DATABASE_MAX_CONNECTIONS', ''],
    ['DATABASE_MAX_CONNECTIONS', 'invalid'],
    ['DATABASE_MAX_CONNECTIONS', '-10'],
  ])('rejects %s=%p', async (env, value) => {
    setEnv(env, value);
    await expect(async () => load()).rejects.toThrow();
  });
});
