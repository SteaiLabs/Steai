import { ConfigService } from '@nestjs/config';
import { decodePaymentRequiredHeader } from '@x402/core/http';
import { x402ResourceServer } from '@x402/core/server';
import type { PaymentRequirements } from '@x402/core/types';

import type { AllConfigType } from '@/config/config.type';
import { bazaarResourceMetadata, buildBazaarExtension } from './bazaar';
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

  it('round-trips Bazaar declarations through the SDK and the 402 header without changing accepts', async () => {
    const service = new X402Service(
      { getOrThrow: () => config } as unknown as ConfigService<AllConfigType>,
      stellarService as never,
    );
    // Exercise real SDK serialization without contacting any facilitator.
    Object.assign(service, {
      server: new x402ResourceServer(),
      available: true,
    });
    const requirements: PaymentRequirements[] = [
      {
        scheme: 'exact',
        network: 'stellar:testnet',
        amount: '110000',
        asset: 'CUSDC',
        payTo: 'GTREASURY',
        maxTimeoutSeconds: 120,
        extra: { areFeesSponsored: true },
      },
    ];
    const before = structuredClone(requirements);
    const extensions = buildBazaarExtension({
      inputFormat: { message: 'hello' },
      outputFormat: { echoed: 'hello' },
    });
    const required = await service.createPaymentRequired(
      requirements,
      'https://gateway.example/v1/gateway/services/echo/call',
      'Echo',
      'Payment required',
      extensions,
      bazaarResourceMetadata('Echo', 'test'),
    );
    expect(required.extensions).toEqual(extensions);
    expect(required.resource).toMatchObject({
      serviceName: 'Echo',
      tags: ['test'],
    });
    expect(required.accepts).toEqual(before);
    expect(requirements).toEqual(before);
    expect(
      decodePaymentRequiredHeader(service.encodePaymentRequired(required)),
    ).toEqual(required);
    const without = await service.createPaymentRequired(
      requirements,
      'https://gateway.example',
      'Echo',
    );
    expect(without).not.toHaveProperty('extensions');
    expect(without.resource).not.toHaveProperty('serviceName');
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
