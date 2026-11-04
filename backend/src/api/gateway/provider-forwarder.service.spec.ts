import axios from 'axios';

import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { assertSafeProviderUrl } from '@/utils/provider-url';
import { ProviderForwarderService } from './provider-forwarder.service';

jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock('@/utils/provider-url', () => ({ assertSafeProviderUrl: jest.fn() }));

function fixture() {
  const x402 = {
    allowInsecureProviderUrls: false,
    maxResponseBytes: 1024,
    signProviderRequest: jest
      .fn()
      .mockReturnValue({ 'X-Steai-Signature': 'gateway-signature' }),
  };
  const service = new ServiceEntity({
    endpointUrl: 'https://provider.example/api',
    timeoutMs: 1000,
  });
  return {
    forwarder: new ProviderForwarderService(x402 as never),
    x402,
    service,
  };
}

describe('ProviderForwarderService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(assertSafeProviderUrl).mockResolvedValue(undefined);
  });
  it('signs exact JSON bytes and configures bounded raw JSON without forwarding client credentials', async () => {
    const h = fixture();
    jest.mocked(axios.post).mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/json' },
      data: '"scalar"',
    });
    expect(
      await h.forwarder.forward(h.service, null, 'request-id'),
    ).toMatchObject({ data: '"scalar"' });
    expect(h.x402.signProviderRequest).toHaveBeenCalledWith(
      'POST',
      h.service.endpointUrl,
      'null',
      'request-id',
    );
    const config = jest.mocked(axios.post).mock.calls[0][2]!;
    expect(config).toMatchObject({
      responseType: 'text',
      timeout: 1000,
      maxRedirects: 0,
      maxContentLength: 1024,
      maxBodyLength: 1024,
    });
    expect(config.headers).not.toHaveProperty('PAYMENT-SIGNATURE');
    expect(config.headers).not.toHaveProperty('X-Steai-Result-Token');
    expect(jest.mocked(assertSafeProviderUrl)).toHaveBeenCalledWith(
      h.service.endpointUrl,
      { allowInsecureLocalhost: false },
    );
  });
  it('preserves transport failure even when axios attaches a partial response', async () => {
    const h = fixture();
    const error = {
      code: 'ETIMEDOUT',
      response: { status: 200, data: 'partial' },
    };
    jest.mocked(axios.post).mockRejectedValue(error);
    await expect(h.forwarder.forward(h.service, {}, 'id')).rejects.toBe(error);
  });
  it('does not contact unsafe endpoints', async () => {
    const h = fixture();
    jest
      .mocked(assertSafeProviderUrl)
      .mockRejectedValueOnce(new Error('unsafe URL'));
    await expect(h.forwarder.forward(h.service, {}, 'id')).rejects.toThrow(
      'unsafe URL',
    );
    expect(axios.post).not.toHaveBeenCalled();
  });
});
