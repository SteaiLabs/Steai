import { Injectable } from '@nestjs/common';
import axios from 'axios';

import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { X402Service } from '@/infra/x402/x402.service';
import { assertSafeProviderUrl } from '@/utils/provider-url';

export type ProviderForwardResult = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  data: unknown;
};

@Injectable()
export class ProviderForwarderService {
  constructor(private readonly x402Service: X402Service) {}

  async forward(
    service: ServiceEntity,
    body: unknown,
    requestId: string,
  ): Promise<ProviderForwardResult> {
    await assertSafeProviderUrl(service.endpointUrl, {
      allowInsecureLocalhost: this.x402Service.allowInsecureProviderUrls,
    });

    const bodyText = JSON.stringify(body === undefined ? {} : body);
    const signatureHeaders = this.x402Service.signProviderRequest(
      'POST',
      service.endpointUrl,
      bodyText,
      requestId,
    );

    // Keep the original JSON text so the gateway can bound/validate it, including
    // JSON scalars. Never accept a partial error response after a transport error.
    const response = await axios.post(service.endpointUrl, bodyText, {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...signatureHeaders,
      },
      timeout: service.timeoutMs,
      maxRedirects: 0,
      maxContentLength: this.x402Service.maxResponseBytes,
      maxBodyLength: this.x402Service.maxResponseBytes,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: () => true,
    });

    return {
      status: response.status,
      headers: response.headers as Record<
        string,
        string | string[] | undefined
      >,
      data: response.data,
    };
  }
}
