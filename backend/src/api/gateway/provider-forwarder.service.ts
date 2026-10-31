import { Injectable } from '@nestjs/common';
import axios, { type AxiosResponse } from 'axios';

import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { X402Service } from '@/libs/x402/x402.service';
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

    const bodyText = JSON.stringify(body ?? {});
    const signatureHeaders = this.x402Service.signProviderRequest(
      'POST',
      service.endpointUrl,
      bodyText,
      requestId,
    );

    let response: AxiosResponse;
    try {
      response = await axios.post(service.endpointUrl, bodyText, {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...signatureHeaders,
        },
        timeout: service.timeoutMs,
        maxRedirects: 0,
        maxContentLength: this.x402Service.maxResponseBytes,
        maxBodyLength: this.x402Service.maxResponseBytes,
        validateStatus: () => true,
      });
    } catch (error) {
      const responseFromError = axios.isAxiosError(error)
        ? error.response
        : undefined;
      if (!responseFromError) {
        throw error;
      }
      response = responseFromError;
    }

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
