import { ConfigService } from '@nestjs/config';

import type { AllConfigType } from '@/config/config.type';
import { X402Service } from './x402.service';

const config = {
  network: 'stellar:testnet' as const,
  facilitatorUrl: 'https://channels.openzeppelin.com/x402/testnet',
  platformFeeBps: 1_000,
  maxResponseBytes: 1_048_576,
  allowInsecureProviderUrls: false,
};

describe('X402Service', () => {
  const stellarService = {
    usdcContractId: 'CUSDC',
  };

  it('fails closed when gateway credentials are missing', async () => {
    const service = new X402Service(
      {
        getOrThrow: jest.fn(() => config),
      } as unknown as ConfigService<AllConfigType>,
      stellarService as never,
    );

    await service.onModuleInit();

    expect(service.isAvailable()).toBe(false);
    expect(service.getUnavailableReason()).toContain('credentials');
    await expect(service.buildRequirements('10000')).rejects.toThrow(
      'x402 gateway credentials are not configured',
    );
  });

  it('calculates the configured platform fee in atomic units', () => {
    const service = new X402Service(
      {
        getOrThrow: jest.fn(() => config),
      } as unknown as ConfigService<AllConfigType>,
      stellarService as never,
    );

    expect(service.calculateFee(100n)).toBe(10n);
    expect(service.calculateFee(101n)).toBe(11n);
  });
});
