import authConfig from './auth.config';

const TEST_SIGNING_SECRET =
  'SBDJYD35R4SYI2KPFCJPAQCFUK3XAKJ36EFPB3LL7XFAP2PFKUVGIPYH';

const VALID_ENV = {
  AUTH_JWT_SECRET: 'jwt-secret',
  AUTH_JWT_TOKEN_EXPIRES_IN: '1d',
  AUTH_REFRESH_SECRET: 'refresh-secret',
  AUTH_REFRESH_TOKEN_EXPIRES_IN: '365d',
  AUTH_STELLAR_SIGNING_SECRET: TEST_SIGNING_SECRET,
  AUTH_STELLAR_HOME_DOMAIN: 'localhost:3001',
  AUTH_STELLAR_WEB_AUTH_DOMAIN: 'localhost:3000',
  AUTH_STELLAR_CHALLENGE_TIMEOUT: '300',
};

describe('auth config', () => {
  const originalEnv = process.env;

  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation();
    jest.spyOn(console, 'info').mockImplementation();
  });
  beforeEach(() => {
    process.env = { ...originalEnv, ...VALID_ENV };
  });
  afterAll(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('maps the AUTH_* variables to typed settings', async () => {
    expect(await authConfig()).toEqual({
      secret: 'jwt-secret',
      expires: '1d',
      refreshSecret: 'refresh-secret',
      refreshExpires: '365d',
      stellarSigningSecret: TEST_SIGNING_SECRET,
      stellarHomeDomain: 'localhost:3001',
      stellarWebAuthDomain: 'localhost:3000',
      stellarChallengeTimeout: 300,
    });
  });

  it.each(Object.keys(VALID_ENV))('fails when %s is missing', async (key) => {
    delete process.env[key];
    await expect(async () => authConfig()).rejects.toThrow();
  });

  it.each([
    ['AUTH_JWT_TOKEN_EXPIRES_IN', 'invalid'],
    ['AUTH_STELLAR_CHALLENGE_TIMEOUT', '0'],
  ])('fails when %s is %p', async (key, value) => {
    process.env[key] = value;
    await expect(async () => authConfig()).rejects.toThrow();
  });
});
