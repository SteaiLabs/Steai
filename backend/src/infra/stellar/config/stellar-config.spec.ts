import stellarConfig from './stellar.config';

// Circle Testnet USDC.
const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const USDC_CONTRACT_ID =
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const TESTNET_ENV = {
  STELLAR_NETWORK: 'TESTNET',
  STELLAR_NETWORK_PASSPHRASE: 'Test SDF Network ; September 2015',
  STELLAR_RPC_URL: 'https://soroban-testnet.stellar.org',
  STELLAR_FRIENDBOT_URL: 'https://friendbot.stellar.org',
  STELLAR_EXPLORER_URL: 'https://stellar.expert/explorer/testnet/',
  STELLAR_USDC_CODE: 'USDC',
  STELLAR_USDC_ISSUER: USDC_ISSUER,
  STELLAR_USDC_CONTRACT_ID: USDC_CONTRACT_ID,
};

describe('stellar config', () => {
  const originalEnv = process.env;

  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation();
    jest.spyOn(console, 'info').mockImplementation();
  });
  beforeEach(() => {
    process.env = { ...originalEnv, ...TESTNET_ENV };
  });
  afterAll(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('reads Testnet endpoints and USDC, dropping the explorer trailing slash', async () => {
    expect(await stellarConfig()).toEqual({
      network: 'TESTNET',
      networkPassphrase: 'Test SDF Network ; September 2015',
      rpcUrl: 'https://soroban-testnet.stellar.org',
      friendbotUrl: 'https://friendbot.stellar.org',
      explorerUrl: 'https://stellar.expert/explorer/testnet',
      usdcCode: 'USDC',
      usdcIssuer: USDC_ISSUER,
      usdcContractId: USDC_CONTRACT_ID,
    });
  });

  it('treats empty Friendbot URL and contract id as unset', async () => {
    process.env.STELLAR_FRIENDBOT_URL = '';
    process.env.STELLAR_USDC_CONTRACT_ID = '';

    const config = await stellarConfig();

    expect(config.friendbotUrl).toBeUndefined();
    expect(config.usdcContractId).toBeUndefined();
  });

  it.each([
    'STELLAR_NETWORK',
    'STELLAR_NETWORK_PASSPHRASE',
    'STELLAR_RPC_URL',
    'STELLAR_EXPLORER_URL',
    'STELLAR_USDC_CODE',
    'STELLAR_USDC_ISSUER',
  ])('fails when %s is missing', async (key) => {
    delete process.env[key];
    await expect(async () => stellarConfig()).rejects.toThrow();
  });

  it('fails for networks other than TESTNET and PUBLIC', async () => {
    process.env.STELLAR_NETWORK = 'FUTURENET';
    await expect(async () => stellarConfig()).rejects.toThrow();
  });
});
