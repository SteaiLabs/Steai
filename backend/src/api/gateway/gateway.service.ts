import crypto from 'node:crypto';

import {
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import { X402Service } from '@/libs/x402/x402.service';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { PaymentPayload, PaymentRequirements } from '@x402/core/types';
import { Repository } from 'typeorm';

import type { AllConfigType } from '@/config/config.type';
import { ProviderForwarderService } from './provider-forwarder.service';

export type GatewayCallResult = {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
};

@Injectable()
export class GatewayService {
  constructor(
    @InjectRepository(ServiceEntity)
    private readonly serviceRepository: Repository<ServiceEntity>,
    @InjectRepository(ServiceRequestEntity)
    private readonly requestRepository: Repository<ServiceRequestEntity>,
    private readonly x402Service: X402Service,
    private readonly providerForwarder: ProviderForwarderService,
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  async call(
    slug: string,
    body: unknown,
    paymentHeader?: string,
  ): Promise<GatewayCallResult> {
    const service = await this.serviceRepository.findOne({
      where: { slug, status: ServiceStatus.ACTIVE },
    });

    if (!service) {
      return { status: 404, body: { error: 'Service not found' } };
    }

    if (!this.x402Service.isAvailable()) {
      throw new ServiceUnavailableException(
        this.x402Service.getUnavailableReason(),
      );
    }

    const providerAmount = BigInt(service.priceAmount);
    const feeAmount = this.x402Service.calculateFee(providerAmount);
    const totalAmount = providerAmount + feeAmount;
    const requirements = await this.x402Service.buildRequirements(
      totalAmount.toString(),
    );
    const resourceUrl = this.getResourceUrl(slug);

    if (!paymentHeader) {
      return await this.paymentRequired(
        requirements,
        resourceUrl,
        service.name,
      );
    }

    let paymentPayload: PaymentPayload;
    try {
      paymentPayload = this.x402Service.decodePaymentSignature(paymentHeader);
    } catch {
      return await this.paymentRequired(
        requirements,
        resourceUrl,
        service.name,
        'Invalid payment signature',
      );
    }

    const matchedRequirements = this.x402Service.findMatchingRequirements(
      requirements,
      paymentPayload,
    );
    if (!matchedRequirements) {
      return await this.paymentRequired(
        requirements,
        resourceUrl,
        service.name,
        'No matching payment requirements',
      );
    }

    let verification;
    try {
      verification = await this.x402Service.verifyPayment(
        paymentPayload,
        matchedRequirements,
      );
    } catch {
      throw new ServiceUnavailableException('Payment verification unavailable');
    }

    if (!verification.isValid) {
      return await this.paymentRequired(
        requirements,
        resourceUrl,
        service.name,
        verification.invalidMessage ||
          verification.invalidReason ||
          'Invalid payment',
      );
    }

    const request = await this.requestRepository.save(
      this.requestRepository.create({
        requestId: crypto.randomUUID(),
        serviceId: service.id,
        payer: verification.payer ?? null,
        providerAmount: providerAmount.toString(),
        feeAmount: feeAmount.toString(),
        totalAmount: totalAmount.toString(),
        status: ServiceRequestStatus.VERIFIED,
        createdBy: SYSTEM_USER_ID,
        updatedBy: SYSTEM_USER_ID,
      }),
    );

    let providerResponse;
    try {
      providerResponse = await this.providerForwarder.forward(
        service,
        body,
        request.requestId,
      );
    } catch (error) {
      await this.markFailed(
        request,
        ServiceRequestStatus.PROVIDER_FAILED,
        errorMessage(error),
      );
      return {
        status: 502,
        body: { error: 'Provider request failed', charged: false },
      };
    }

    request.providerStatusCode = providerResponse.status;
    request.status = ServiceRequestStatus.FORWARDED;
    await this.requestRepository.save(request);

    const providerBody = this.parseProviderResponse(providerResponse);
    if (!isJsonResponse(providerResponse.headers) || !providerBody.ok) {
      await this.markFailed(
        request,
        ServiceRequestStatus.PROVIDER_FAILED,
        providerBody.ok
          ? 'Provider response must be JSON'
          : 'Provider response was not valid JSON',
      );
      return {
        status: 502,
        body: {
          error: 'Provider returned an invalid response',
          charged: false,
        },
      };
    }

    if (providerResponse.status < 200 || providerResponse.status >= 300) {
      await this.markFailed(
        request,
        ServiceRequestStatus.PROVIDER_FAILED,
        `Provider returned HTTP ${providerResponse.status}`,
      );
      return {
        status: 502,
        body: { error: 'Provider request failed', charged: false },
      };
    }

    let settlement;
    try {
      settlement = await this.x402Service.settlePayment(
        paymentPayload,
        matchedRequirements,
      );
    } catch (error) {
      await this.markFailed(
        request,
        ServiceRequestStatus.SETTLE_FAILED,
        errorMessage(error),
      );
      return {
        status: 502,
        body: { error: 'Payment settlement failed', charged: false },
      };
    }

    if (!settlement.success) {
      await this.markFailed(
        request,
        ServiceRequestStatus.SETTLE_FAILED,
        settlement.errorMessage ||
          settlement.errorReason ||
          'Payment settlement failed',
      );
      return {
        status: 502,
        body: { error: 'Payment settlement failed', charged: false },
      };
    }

    request.status = ServiceRequestStatus.SETTLED;
    request.txHash = settlement.transaction;
    await this.requestRepository.save(request);

    return {
      status: 200,
      headers: {
        'PAYMENT-RESPONSE': this.x402Service.encodePaymentResponse(settlement),
      },
      body: providerBody.data,
    };
  }

  private async paymentRequired(
    requirements: PaymentRequirements[],
    resourceUrl: string,
    description: string,
    error?: string,
  ): Promise<GatewayCallResult> {
    const paymentRequired = await this.x402Service.createPaymentRequired(
      requirements,
      resourceUrl,
      description,
      error,
    );

    return {
      status: 402,
      headers: {
        'PAYMENT-REQUIRED':
          this.x402Service.encodePaymentRequired(paymentRequired),
      },
      body: paymentRequired,
    };
  }

  private getResourceUrl(slug: string): string {
    const appUrl = this.configService.get('app.url', { infer: true }) ?? '';
    return `${appUrl.replace(/\/+$/, '')}/v1/gateway/services/${encodeURIComponent(slug)}/call`;
  }

  private parseProviderResponse(response: {
    data: unknown;
  }): { ok: true; data: unknown } | { ok: false } {
    if (typeof response.data !== 'string') {
      return { ok: true, data: response.data };
    }

    try {
      return { ok: true, data: JSON.parse(response.data) };
    } catch {
      return { ok: false };
    }
  }

  private async markFailed(
    request: ServiceRequestEntity,
    status: ServiceRequestStatus,
    reason: string,
  ): Promise<void> {
    request.status = status;
    request.failureReason = reason.slice(0, 500);
    await this.requestRepository.save(request);
  }
}

function isJsonResponse(
  headers: Record<string, string | string[] | undefined>,
): boolean {
  const contentType = headers['content-type'];
  const value = Array.isArray(contentType) ? contentType[0] : contentType;
  return value?.toLowerCase().includes('application/json') === true;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Provider request failed';
}
