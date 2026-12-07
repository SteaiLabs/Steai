// Deterministic env for unit tests. Specs never touch a real database or network;
// these values only satisfy the typed config validators at module load.
Object.assign(process.env, {
  NODE_ENV: 'test',

  APP_NAME: 'STEAI API',
  APP_URL: 'http://localhost:3000',
  APP_PORT: '3000',
  APP_DEBUG: 'false',
  APP_LOG_LEVEL: 'debug',
  APP_LOG_SERVICE: 'console',
  APP_CORS_ORIGIN: 'http://localhost:3000,http://example.com',

  DATABASE_TYPE: 'postgres',
  DATABASE_HOST: 'localhost',
  DATABASE_PORT: '5432',
  DATABASE_USERNAME: 'postgres',
  DATABASE_PASSWORD: 'postgres',
  DATABASE_NAME: 'steai_test',
  DATABASE_LOGGING: 'true',
  DATABASE_SYNCHRONIZE: 'false',
  DATABASE_MAX_CONNECTIONS: '100',
  DATABASE_SSL_ENABLED: 'false',
  DATABASE_REJECT_UNAUTHORIZED: 'false',
  DATABASE_CA: '',
  DATABASE_KEY: '',
  DATABASE_CERT: '',

  AUTH_JWT_SECRET: 'secret',
  AUTH_JWT_TOKEN_EXPIRES_IN: '1d',
  AUTH_REFRESH_SECRET: 'secret_for_refresh',
  AUTH_REFRESH_TOKEN_EXPIRES_IN: '365d',
  // Throwaway Testnet key used only to sign SEP-10 challenges in tests.
  AUTH_STELLAR_SIGNING_SECRET:
    'SBDJYD35R4SYI2KPFCJPAQCFUK3XAKJ36EFPB3LL7XFAP2PFKUVGIPYH',
  AUTH_STELLAR_NETWORK_PASSPHRASE: 'Test SDF Network ; September 2015',
  AUTH_STELLAR_HOME_DOMAIN: 'localhost:3001',
  AUTH_STELLAR_WEB_AUTH_DOMAIN: 'localhost:3000',
  AUTH_STELLAR_CHALLENGE_TIMEOUT: '300',
});
