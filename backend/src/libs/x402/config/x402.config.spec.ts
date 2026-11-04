import x402Config from './x402.config';

describe('x402 timeout config', () => {
  const env = process.env;
  beforeEach(() => {
    process.env = {};
  });
  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  it('uses safe defaults and accepts overrides', async () => {
    expect(await x402Config()).toMatchObject({
      facilitatorTimeoutMs: 30000,
      settleTimeoutMs: 35000,
      maxConcurrentPerPayer: 3,
    });
    process.env.GATEWAY_SETTLE_TIMEOUT_MS = '500';
    expect((await x402Config()).settleTimeoutMs).toBe(500);
  });

  it.each([
    'X402_FACILITATOR_TIMEOUT_MS',
    'GATEWAY_SETTLE_TIMEOUT_MS',
    'GATEWAY_MAX_CONCURRENT_PER_PAYER',
  ])('rejects invalid %s', (key) => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    process.env[key] = '0';
    expect(() => x402Config()).toThrow(key);
  });
});
