import type { ConfigService } from '@nestjs/config';

import { ServiceRequestStatus } from '@/api/provider/entities/service-request.entity';
import { ServiceStatus } from '@/api/provider/entities/service.entity';
import type { AllConfigType } from '@/config/config.type';
import { GatewayService } from './gateway.service';

const service = {
  id: 'service-id',
  slug: 'echo',
  name: 'Echo',
  status: ServiceStatus.ACTIVE,
  priceAmount: '100000',
  endpointUrl: 'https://provider.example/echo',
  timeoutMs: 30_000,
};

const requirements = [
  {
    scheme: 'exact',
    network: 'stellar:testnet',
    asset: 'CUSDC',
    amount: '110000',
    payTo: 'GTREASURY',
    maxTimeoutSeconds: 120,
    extra: {},
  },
];

function createGateway(overrides: Record<string, unknown> = {}) {
  const requestEntity = {
    requestId: 'request-id',
    status: ServiceRequestStatus.VERIFIED,
    createdBy: 'system',
    updatedBy: 'system',
    txHash: null as string | null,
    failureReason: null as string | null,
    providerStatusCode: null as number | null,
  };
  const serviceRepository = {
    findOne: jest.fn().mockResolvedValue(service),
  };
  const requestRepository = {
    create: jest.fn().mockReturnValue(requestEntity),
    save: jest.fn().mockImplementation(async (value) => value),
  };
  const x402Service = {
    isAvailable: jest.fn().mockReturnValue(true),
    getUnavailableReason: jest.fn(),
    buildRequirements: jest.fn().mockResolvedValue(requirements),
    createPaymentRequired: jest.fn().mockResolvedValue({
      x402Version: 2,
      resource: { url: 'http://localhost/v1/gateway/services/echo/call' },
      accepts: requirements,
    }),
    encodePaymentRequired: jest.fn().mockReturnValue('payment-required'),
    decodePaymentSignature: jest.fn().mockReturnValue({
      x402Version: 2,
      accepted: requirements[0],
      payload: {},
    }),
    findMatchingRequirements: jest.fn().mockReturnValue(requirements[0]),
    verifyPayment: jest
      .fn()
      .mockResolvedValue({ isValid: true, payer: 'GPAYER' }),
    settlePayment: jest.fn().mockResolvedValue({
      success: true,
      transaction: 'tx-hash',
      network: 'stellar:testnet',
    }),
    encodePaymentResponse: jest.fn().mockReturnValue('payment-response'),
    calculateFee: jest.fn().mockReturnValue(10_000n),
    ...overrides,
  };
  const providerForwarder = {
    forward: jest.fn().mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/json' },
      data: { echoed: true },
    }),
  };
  const configService = {
    get: jest.fn(() => 'http://localhost:3000'),
  } as unknown as ConfigService<AllConfigType>;

  return {
    requestEntity,
    requestRepository,
    x402Service,
    providerForwarder,
    gateway: new GatewayService(
      serviceRepository as never,
      requestRepository as never,
      x402Service as never,
      providerForwarder as never,
      configService,
    ),
  };
}

describe('GatewayService', () => {
  it('returns a 402 payment challenge before forwarding', async () => {
    const { gateway, providerForwarder } = createGateway();

    const result = await gateway.call('echo', { hello: 'world' });

    expect(result.status).toBe(402);
    expect(result.headers).toEqual({ 'PAYMENT-REQUIRED': 'payment-required' });
    expect(providerForwarder.forward).not.toHaveBeenCalled();
  });

  it('returns 402 for an invalid payment', async () => {
    const { gateway, x402Service } = createGateway();
    x402Service.verifyPayment.mockResolvedValue({
      isValid: false,
      invalidMessage: 'payment rejected',
    });

    const result = await gateway.call('echo', { hello: 'world' }, 'payment');

    expect(result.status).toBe(402);
    expect(x402Service.createPaymentRequired).toHaveBeenCalledWith(
      requirements,
      expect.any(String),
      service.name,
      'payment rejected',
    );
    expect(x402Service.settlePayment).not.toHaveBeenCalled();
  });

  it('does not settle when the provider fails', async () => {
    const { gateway, providerForwarder, x402Service, requestEntity } =
      createGateway();
    providerForwarder.forward.mockRejectedValue(new Error('provider offline'));

    const result = await gateway.call('echo', { hello: 'world' }, 'payment');

    expect(result).toEqual({
      status: 502,
      body: { error: 'Provider request failed', charged: false },
    });
    expect(x402Service.settlePayment).not.toHaveBeenCalled();
    expect(requestEntity.status).toBe(ServiceRequestStatus.PROVIDER_FAILED);
  });

  it('does not settle after a provider 5xx response', async () => {
    const { gateway, providerForwarder, x402Service, requestEntity } =
      createGateway();
    providerForwarder.forward.mockResolvedValue({
      status: 500,
      headers: { 'content-type': 'application/json' },
      data: { error: 'provider failed' },
    });

    const result = await gateway.call('echo', { hello: 'world' }, 'payment');

    expect(result).toEqual({
      status: 502,
      body: { error: 'Provider request failed', charged: false },
    });
    expect(x402Service.settlePayment).not.toHaveBeenCalled();
    expect(requestEntity.status).toBe(ServiceRequestStatus.PROVIDER_FAILED);
  });

  it('settles after a valid JSON provider response', async () => {
    const { gateway, x402Service, requestEntity } = createGateway();

    const result = await gateway.call('echo', { hello: 'world' }, 'payment');

    expect(result).toEqual({
      status: 200,
      headers: { 'PAYMENT-RESPONSE': 'payment-response' },
      body: { echoed: true },
    });
    expect(x402Service.settlePayment).toHaveBeenCalledTimes(1);
    expect(requestEntity.status).toBe(ServiceRequestStatus.SETTLED);
    expect(requestEntity.txHash).toBe('tx-hash');
  });
});
