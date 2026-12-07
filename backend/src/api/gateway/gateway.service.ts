import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  PaymentPayload,
  PaymentRequirements,
  SettleResponse,
} from '@x402/core/types';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';

import { ReconciliationStatus } from '@/api/payout/entities/payout-batch.entity';
import {
  RequestSnapshotSource,
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import {
  ServiceEntity,
  ServiceStatus,
} from '@/api/provider/entities/service.entity';
import type { AllConfigType } from '@/config/config.type';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import type { PaymentAuth } from '@/infra/stellar/payment-auth';
import { UsdcLedgerService } from '@/infra/stellar/usdc-ledger.service';
import type { TransferProof } from '@/infra/stellar/usdc-ledger.types';
import {
  bazaarResourceMetadata,
  buildBazaarExtension,
} from '@/infra/x402/bazaar';
import {
  assertSameRequestFingerprint,
  requestFingerprint,
} from '@/infra/x402/request-fingerprint';
import { X402Service } from '@/infra/x402/x402.service';
import type { GatewayRequestStatusResDto } from './dto/gateway-request-status.res.dto';
import {
  isRetryableFailure,
  paymentAuthFromRequest,
} from './gateway-request.state';
import {
  GatewayRequestStore,
  type RequestIdentity,
} from './gateway-request.store';
import {
  ProviderForwarderService,
  type ProviderForwardResult,
} from './provider-forwarder.service';
import {
  hasResultCapability,
  isResultToken,
  newResultToken,
  RESULT_TOKEN_HEADER,
  resultTokenHash,
} from './result-capability';

export type GatewayCallResult = {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
};
export type GatewayCallOptions = {
  idempotencyKey?: string;
  resultToken?: string;
};
type CallContext = {
  requestId: string;
  persisted: boolean;
  ownedBeforeSubmit: boolean;
  submitted: boolean;
  returnToken?: string;
  txHint?: string;
};

@Injectable()
export class GatewayService {
  constructor(
    @InjectRepository(ServiceEntity)
    private readonly serviceRepository: Repository<ServiceEntity>,
    private readonly requests: GatewayRequestStore,
    private readonly x402Service: X402Service,
    private readonly providerForwarder: ProviderForwarderService,
    private readonly configService: ConfigService<AllConfigType>,
    private readonly ledger: UsdcLedgerService,
  ) {}

  async call(
    slug: string,
    body: unknown,
    paymentHeader?: string,
    options: GatewayCallOptions = {},
  ): Promise<GatewayCallResult> {
    const context: CallContext = {
      requestId: randomUUID(),
      persisted: false,
      ownedBeforeSubmit: false,
      submitted: false,
    };
    let result: GatewayCallResult;
    try {
      result = await this.performCall(
        slug,
        body === undefined ? {} : body,
        paymentHeader,
        options,
        context,
      );
    } catch {
      // No third-party errors/headers/credentials in logs, storage or public DTOs.
      // A database exception after submission is NOT evidence of non-payment.
      if (context.submitted) {
        try {
          await this.requests.transition(
            context.requestId,
            [ServiceRequestStatus.SETTLING],
            {
              status: ServiceRequestStatus.SETTLE_UNKNOWN,
              failureReason: 'settlement_persistence_unknown',
              ...(context.txHint ? { txHash: context.txHint } : {}),
            },
          );
        } catch {
          /* Keep the durable SETTLING row for recovery when DB returns. */
        }
      }
      result = context.submitted
        ? this.pending(context.requestId, context.txHint)
        : {
            status: 503,
            body: {
              error: 'Gateway temporarily unavailable',
              charged:
                context.ownedBeforeSubmit || !paymentHeader ? false : 'unknown',
            },
          };
    }
    return this.decorate(result, context.requestId, context.returnToken);
  }

  async getRequestStatus(
    requestId: string,
    resultToken?: string,
  ): Promise<GatewayCallResult> {
    if (!isRequestId(requestId))
      return this.decorate(
        { status: 404, body: { error: 'Request not found' } },
        randomUUID(),
      );
    try {
      const row = await this.requests.findByRequestId(requestId);
      if (!row)
        return this.decorate(
          { status: 404, body: { error: 'Request not found' } },
          requestId,
        );
      const body: GatewayRequestStatusResDto = this.publicStatus(row);
      if (
        hasResultCapability(row.resultTokenHash, resultToken) &&
        this.canReturnResult(row)
      )
        body.result = row.responseBody;
      return this.decorate({ status: 200, body }, requestId);
    } catch {
      return this.decorate(
        {
          status: 503,
          body: {
            error: 'Request status temporarily unavailable',
            charged: 'unknown',
          },
        },
        requestId,
      );
    }
  }

  private async performCall(
    slug: string,
    body: unknown,
    paymentHeader: string | undefined,
    options: GatewayCallOptions,
    context: CallContext,
  ): Promise<GatewayCallResult> {
    if (
      options.resultToken !== undefined &&
      !isResultToken(options.resultToken)
    )
      return this.badRequest('invalid_result_token');
    if (
      options.idempotencyKey !== undefined &&
      (typeof options.idempotencyKey !== 'string' ||
        !/^[\x21-\x7e]{1,100}$/.test(options.idempotencyKey))
    )
      return this.badRequest('invalid_idempotency_key');
    let fingerprint: string;
    try {
      fingerprint = requestFingerprint(body);
    } catch {
      return this.badRequest('invalid_json_body');
    }
    // A slug can be reused, but purchased results belong to the original service ID.
    const candidates = await this.serviceRepository.find({
      where: { slug },
      withDeleted: Boolean(paymentHeader),
      order: { createdAt: 'DESC' },
    });
    const service = candidates.find((item) => !item.deletedAt) ?? candidates[0];
    if (!service)
      return {
        status: 404,
        body: { error: 'Service not found', charged: false },
      };
    let payload: PaymentPayload | undefined;
    let auth: PaymentAuth | undefined;
    if (paymentHeader) {
      try {
        payload = this.x402Service.decodePaymentSignature(paymentHeader);
        auth = this.x402Service.extractPaymentAuth(payload);
      } catch {
        /* Challenge below, with no raw decoder exception. */
      }
    }
    if (auth && payload) {
      const existing = await this.requests.findByPaymentHash(auth.paymentHash);
      if (existing) {
        context.requestId = existing.requestId;
        const original = candidates.find(
          (item) => item.id === existing.serviceId,
        );
        return this.paymentReplay(
          existing,
          original ?? service,
          body,
          auth,
          options,
        );
      }
      if (options.idempotencyKey) {
        for (const candidate of [
          service,
          ...candidates.filter((item) => item !== service),
        ]) {
          const identity = this.identity(
            candidate,
            auth,
            options.idempotencyKey,
          );
          const prior = await this.requests.findByIdempotency(identity);
          if (!prior) continue;
          context.requestId = prior.requestId;
          if (!this.sameBody(prior, candidate, body))
            return this.conflict(prior, 'idempotency_body_conflict');
          if (!isRetryableFailure(prior)) {
            if (hasResultCapability(prior.resultTokenHash, options.resultToken))
              return this.replay(prior, true);
            // Even unconsumed auth can be public in a failed transaction.
            // Only the independent off-chain capability authorizes cached data.
            return this.conflict(prior, 'replay_authorization_required');
          }
          // Never retry a failed purchase against a replacement provider.
          if (candidate !== service)
            return this.conflict(prior, 'service_replaced');
          break;
        }
      }
    }
    if (service.status !== ServiceStatus.ACTIVE || service.deletedAt)
      return {
        status: 404,
        body: { error: 'Service not found', charged: false },
      };
    if (!this.x402Service.isAvailable())
      return {
        status: 503,
        body: { error: 'Payment service unavailable', charged: false },
      };
    const providerAmount = BigInt(service.priceAmount);
    const feeAmount = this.x402Service.calculateFee(providerAmount);
    const totalAmount = providerAmount + feeAmount;
    const requirements = await this.x402Service.buildRequirements(
      totalAmount.toString(),
    );
    if (!payload || !auth)
      return this.paymentRequired(
        service,
        requirements,
        paymentHeader ? 'Invalid payment authorization' : undefined,
      );
    const matched = this.x402Service.findMatchingRequirements(
      requirements,
      payload,
    );
    if (!matched || auth.amount !== totalAmount.toString())
      return this.paymentRequired(
        service,
        requirements,
        'No matching payment requirements',
      );
    if (!(await this.verifyFresh(payload, auth, matched)))
      return (
        (await this.replayAfterAdmissionRace(
          service,
          body,
          auth,
          options,
          context,
        )) ??
        this.paymentRequired(
          service,
          requirements,
          'Invalid payment authorization',
        )
      );
    const latest = await this.ledger.getLatestLedger();
    if (
      auth.expirationLedger <= latest.sequence ||
      !(await this.ledger.isPaymentAuthUnconsumed(auth))
    )
      return (
        (await this.replayAfterAdmissionRace(
          service,
          body,
          auth,
          options,
          context,
        )) ??
        this.paymentRequired(
          service,
          requirements,
          'Payment authorization expired or consumed',
        )
      );
    const token = options.resultToken ?? newResultToken();
    // A failed prior attempt may share an idempotency key, but needs a NEW payment identity.
    context.requestId = randomUUID();
    const reservation = await this.requests.reserve(
      {
        requestId: context.requestId,
        serviceId: service.id,
        payer: auth.payer,
        network: auth.network,
        paymentHash: auth.paymentHash,
        signedAuthDigest: auth.signedAuthDigest,
        authNonce: auth.nonce,
        authExpirationLedger: String(auth.expirationLedger),
        startLedger: latest.sequence,
        idempotencyKey: options.idempotencyKey ?? null,
        requestFingerprint: fingerprint,
        resultTokenHash: resultTokenHash(token),
        providerUserId: service.userId,
        payoutWallet: service.payoutWallet,
        snapshotSource: RequestSnapshotSource.CAPTURED,
        payTo: auth.payTo,
        providerAmount: providerAmount.toString(),
        feeAmount: feeAmount.toString(),
        totalAmount: totalAmount.toString(),
        status: ServiceRequestStatus.VERIFIED,
        createdBy: SYSTEM_USER_ID,
        updatedBy: SYSTEM_USER_ID,
      },
      latest.sequence,
      this.configService.get('x402.maxConcurrentPerPayer', { infer: true }) ??
        3,
    );
    if (reservation.kind === 'limited')
      return {
        status: 429,
        headers: { 'Retry-After': '1' },
        body: {
          error: 'Too many in-flight payments',
          code: 'payer_concurrency_limit',
          charged: false,
        },
      };
    const row = reservation.row;
    context.requestId = row.requestId;
    if (reservation.kind === 'payment')
      return this.paymentReplay(row, service, body, auth, options);
    if (reservation.kind === 'idempotency') {
      if (!this.sameBody(row, service, body))
        return this.conflict(row, 'idempotency_body_conflict');
      // A valid payment signature is not a private result-access credential.
      if (!hasResultCapability(row.resultTokenHash, options.resultToken))
        return this.conflict(row, 'replay_authorization_required');
      return this.replay(row, true);
    }
    context.persisted = true;
    context.ownedBeforeSubmit = true;
    context.returnToken = token;
    if (
      !(await this.requests.transition(
        row.requestId,
        [ServiceRequestStatus.VERIFIED],
        { status: ServiceRequestStatus.FORWARDED },
      ))
    )
      return this.currentOutcome(row, token);
    let providerResponse: ProviderForwardResult;
    try {
      providerResponse = await this.providerForwarder.forward(
        service,
        body,
        row.requestId,
      );
    } catch (error) {
      return this.providerFailure(
        row,
        token,
        isProviderTimeout(error)
          ? ServiceRequestStatus.PROVIDER_TIMEOUT
          : ServiceRequestStatus.PROVIDER_FAILED,
        'provider_transport_error',
      );
    }
    if (
      !Number.isInteger(providerResponse.status) ||
      providerResponse.status < 200 ||
      providerResponse.status >= 300
    )
      return this.providerFailure(
        row,
        token,
        ServiceRequestStatus.PROVIDER_FAILED,
        'provider_http_error',
        providerResponse.status,
      );
    const parsed = parseProviderJson(
      providerResponse,
      this.x402Service.maxResponseBytes,
    );
    if (parsed.ok === false)
      return this.providerFailure(
        row,
        token,
        ServiceRequestStatus.PROVIDER_FAILED,
        parsed.reason,
        providerResponse.status,
      );
    // Body is bounded and durable BEFORE SETTLING; recovery can later release it.
    if (
      !(await this.requests.transition(
        row.requestId,
        [ServiceRequestStatus.FORWARDED],
        {
          responseBody: parsed.data,
          responseStatusCode: 200,
          providerStatusCode: providerResponse.status,
        },
      ))
    )
      return this.currentOutcome(row, token);
    if (
      !(await this.requests.transition(
        row.requestId,
        [ServiceRequestStatus.FORWARDED],
        { status: ServiceRequestStatus.SETTLING, settlingAt: new Date() },
      ))
    )
      return this.currentOutcome(row, token);
    row.responseBody = parsed.data;
    row.responseStatusCode = 200;
    context.submitted = true;
    let settlement: unknown;
    try {
      settlement = await this.x402Service.settlePayment(payload, matched);
    } catch (error) {
      settlement = error;
    }
    const hint = transactionHint(settlement);
    context.txHint = hint;
    // Every facilitator negative/exception defaults UNKNOWN. A hash is only a hint.
    // Positive chain proof, not the SDK's success flag, is authoritative.
    let proof: TransferProof | null = null;
    if (hint) {
      try {
        proof = await deadline(
          this.ledger.getTransferProof(hint, auth),
          Math.min(
            this.configService.get('x402.settleTimeoutMs', { infer: true }) ??
              35_000,
            10_000,
          ),
        );
      } catch {
        /* RPC unavailable: withhold the body and let recovery retry. */
      }
    }
    if (proof) {
      const now = new Date();
      const paymentResponse = this.x402Service.encodePaymentResponse({
        success: true,
        transaction: proof.txHash,
        network: auth.network,
        payer: auth.payer,
      } satisfies SettleResponse);
      const updated = await this.requests.transition(
        row.requestId,
        [ServiceRequestStatus.SETTLING, ServiceRequestStatus.SETTLE_UNKNOWN],
        {
          status: ServiceRequestStatus.SETTLED,
          txHash: proof.txHash,
          settledAt: now,
          paymentResponse,
          reconciliationStatus: ReconciliationStatus.MATCHED,
          reconciliationProof: proof,
          reconciledAt: now,
          failureReason: null,
        },
      );
      if (!updated) return this.currentOutcome(row, token);
      return {
        status: 200,
        headers: { 'PAYMENT-RESPONSE': paymentResponse },
        body: parsed.data,
      };
    }
    // Conditional update cannot downgrade a concurrently recovered settlement.
    const changed = await this.requests.transition(
      row.requestId,
      [ServiceRequestStatus.SETTLING],
      {
        status: ServiceRequestStatus.SETTLE_UNKNOWN,
        failureReason: 'settlement_outcome_unknown',
        ...(hint ? { txHash: hint } : {}),
      },
    );
    return changed
      ? this.pending(row.requestId, hint)
      : this.currentOutcome(row, token);
  }

  private async replayAfterAdmissionRace(
    service: ServiceEntity,
    body: unknown,
    auth: PaymentAuth,
    options: GatewayCallOptions,
    context: CallContext,
  ): Promise<GatewayCallResult | null> {
    // Another process may commit/settle between the fast replay lookup and verify.
    const payment = await this.requests.findByPaymentHash(auth.paymentHash);
    if (payment) {
      context.requestId = payment.requestId;
      return this.paymentReplay(payment, service, body, auth, options);
    }
    if (options.idempotencyKey) {
      const prior = await this.requests.findByIdempotency(
        this.identity(service, auth, options.idempotencyKey),
      );
      if (prior && !isRetryableFailure(prior)) {
        context.requestId = prior.requestId;
        if (!this.sameBody(prior, service, body))
          return this.conflict(prior, 'idempotency_body_conflict');
        return this.replay(
          prior,
          hasResultCapability(prior.resultTokenHash, options.resultToken),
        );
      }
    }
    return null;
  }

  private async verifyFresh(
    payload: PaymentPayload,
    auth: PaymentAuth,
    requirements: PaymentRequirements,
  ): Promise<boolean> {
    const result = await this.x402Service.verifyPayment(payload, requirements);
    return result.isValid === true && result.payer === auth.payer;
  }

  private paymentReplay(
    row: ServiceRequestEntity,
    service: ServiceEntity,
    body: unknown,
    auth: PaymentAuth,
    options: GatewayCallOptions,
  ): GatewayCallResult {
    if (!this.sameBody(row, service, body))
      return this.conflict(row, 'payment_request_conflict');
    if (
      row.signedAuthDigest !== auth.signedAuthDigest ||
      (options.idempotencyKey !== undefined &&
        options.idempotencyKey !== row.idempotencyKey)
    )
      return this.conflict(row, 'payment_identity_conflict');
    return this.replay(
      row,
      hasResultCapability(row.resultTokenHash, options.resultToken),
    );
  }

  private replay(
    row: ServiceRequestEntity,
    authorized: boolean,
  ): GatewayCallResult {
    if (!authorized) return this.conflict(row, 'replay_authorization_required');
    if (this.canReturnResult(row))
      return {
        status: row.responseStatusCode!,
        headers: {
          'X-Steai-Idempotent-Replay': 'true',
          ...(row.paymentResponse
            ? { 'PAYMENT-RESPONSE': row.paymentResponse }
            : {}),
        },
        body: row.responseBody,
      };
    if (isRetryableFailure(row)) return this.failedOutcome(row, true);
    return this.conflict(row, 'request_in_progress');
  }

  private async currentOutcome(
    row: ServiceRequestEntity,
    token: string,
  ): Promise<GatewayCallResult> {
    const current = await this.requests.findByRequestId(row.requestId);
    if (!current) return this.pending(row.requestId);
    if (this.canReturnResult(current) || isRetryableFailure(current))
      return this.replay(
        current,
        hasResultCapability(current.resultTokenHash, token),
      );
    return this.pending(
      row.requestId,
      transactionHint({ transaction: current.txHash }),
    );
  }

  private async providerFailure(
    row: ServiceRequestEntity,
    token: string,
    status: ServiceRequestStatus,
    reason: string,
    providerStatusCode?: number,
  ): Promise<GatewayCallResult> {
    const changed = await this.requests.transition(
      row.requestId,
      [ServiceRequestStatus.FORWARDED],
      {
        status,
        failureReason: reason,
        responseStatusCode: PROVIDER_FAILURE_HTTP_STATUS,
        ...(Number.isInteger(providerStatusCode) ? { providerStatusCode } : {}),
      },
    );
    return changed
      ? this.failedOutcome(Object.assign(row, { status }), false)
      : this.currentOutcome(row, token);
  }

  private failedOutcome(
    row: ServiceRequestEntity,
    replay: boolean,
  ): GatewayCallResult {
    return {
      status: PROVIDER_FAILURE_HTTP_STATUS,
      headers: replay ? { 'X-Steai-Idempotent-Replay': 'true' } : {},
      body: {
        ...this.publicStatus(row),
        error:
          row.status === ServiceRequestStatus.PROVIDER_TIMEOUT
            ? 'Provider request timed out'
            : 'Request failed without settlement',
      },
    };
  }

  private hasConfirmedPayment(row: ServiceRequestEntity): boolean {
    try {
      if (
        row.status !== ServiceRequestStatus.SETTLED ||
        row.reconciliationStatus !== ReconciliationStatus.MATCHED ||
        !row.reconciliationProof
      )
        return false;
      const proof = row.reconciliationProof as TransferProof;
      const auth = paymentAuthFromRequest(row, proof.auth.contractId);
      return (
        !!auth &&
        row.txHash === proof.txHash &&
        this.ledger.matchesStoredTransferProof(proof, auth)
      );
    } catch {
      return false;
    }
  }

  private canReturnResult(row: ServiceRequestEntity): boolean {
    return (
      row.responseStatusCode === 200 &&
      row.responseBody !== undefined &&
      this.hasConfirmedPayment(row)
    );
  }

  private publicStatus(row: ServiceRequestEntity): GatewayRequestStatusResDto {
    const txHash = transactionHint({ transaction: row.txHash }) ?? null;
    const explorer = this.configService.get('stellar.explorerUrl', {
      infer: true,
    });
    return {
      requestId: row.requestId,
      status: ServiceRequestStatus[row.status]?.toLowerCase() ?? 'unknown',
      charged: this.hasConfirmedPayment(row)
        ? true
        : isRetryableFailure(row)
          ? false
          : 'unknown',
      txHash,
      explorerUrl:
        txHash && explorer
          ? `${explorer.replace(/\/+$/, '')}/tx/${txHash}`
          : null,
    };
  }

  private pending(requestId: string, txHash?: string): GatewayCallResult {
    return {
      status: 202,
      body: {
        requestId,
        status: 'pending',
        charged: 'unknown',
        statusUrl: this.statusUrl(requestId),
        txHash: txHash ?? null,
      },
    };
  }

  private conflict(row: ServiceRequestEntity, code: string): GatewayCallResult {
    return {
      status: 409,
      body: {
        ...this.publicStatus(row),
        code,
        statusUrl: this.statusUrl(row.requestId),
      },
    };
  }

  private sameBody(
    row: ServiceRequestEntity,
    service: ServiceEntity,
    body: unknown,
  ): boolean {
    try {
      assertSameRequestFingerprint(row.requestFingerprint, body);
      return row.serviceId === service.id;
    } catch {
      return false;
    }
  }

  private identity(
    service: ServiceEntity,
    auth: PaymentAuth,
    key: string,
  ): RequestIdentity {
    return {
      serviceId: service.id,
      network: auth.network,
      payer: auth.payer,
      idempotencyKey: key,
    };
  }

  private async paymentRequired(
    service: ServiceEntity,
    requirements: PaymentRequirements[],
    error?: string,
  ): Promise<GatewayCallResult> {
    const paymentRequired = await this.x402Service.createPaymentRequired(
      requirements,
      `${this.appUrl()}/v1/gateway/services/${encodeURIComponent(service.slug)}/call`,
      service.name,
      error,
      buildBazaarExtension(service),
      bazaarResourceMetadata(service.name, service.category),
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

  private statusUrl(requestId: string): string {
    return `${this.appUrl()}/v1/gateway/requests/${encodeURIComponent(requestId)}`;
  }
  private appUrl(): string {
    return (this.configService.get('app.url', { infer: true }) ?? '').replace(
      /\/+$/,
      '',
    );
  }
  private badRequest(code: string): GatewayCallResult {
    return { status: 400, body: { code, charged: false } };
  }
  private decorate(
    result: GatewayCallResult,
    requestId: string,
    token?: string,
  ): GatewayCallResult {
    return {
      ...result,
      headers: {
        ...result.headers,
        'X-Steai-Request-Id': requestId,
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
        ...(token ? { [RESULT_TOKEN_HEADER]: token } : {}),
      },
    };
  }
}

/**
 * Provider failures and timeouts are reported as 424 Failed Dependency, not
 * 502/504: CDN proxies such as Cloudflare replace origin 502/504 responses with
 * their own HTML page and drop X-Steai-Request-Id, which would leave clients
 * unable to confirm the conclusive not-charged outcome. The JSON body's
 * `status` (provider_failed / provider_timeout) carries the distinction.
 */
export const PROVIDER_FAILURE_HTTP_STATUS = 424;

function isRequestId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
function isProviderTimeout(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
  );
}
export function transactionHint(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || !('transaction' in value))
    return undefined;
  return typeof value.transaction === 'string' &&
    /^[0-9a-f]{64}$/i.test(value.transaction)
    ? value.transaction.toLowerCase()
    : undefined;
}
function parseProviderJson(
  response: ProviderForwardResult,
  maxBytes: number,
): { ok: true; data: unknown } | { ok: false; reason: string } {
  const contentType = response.headers['content-type'];
  const type = (Array.isArray(contentType) ? contentType[0] : contentType)
    ?.split(';')[0]
    .trim()
    .toLowerCase();
  if (
    type !== 'application/json' &&
    !/^application\/[\w.-]+\+json$/.test(type ?? '')
  )
    return { ok: false, reason: 'provider_non_json' };
  try {
    const raw =
      typeof response.data === 'string'
        ? response.data
        : JSON.stringify(response.data);
    if (typeof raw !== 'string')
      return { ok: false, reason: 'provider_invalid_json' };
    if (Buffer.byteLength(raw, 'utf8') > maxBytes)
      return { ok: false, reason: 'provider_response_too_large' };
    const data: unknown = JSON.parse(raw);
    if (typeof response.data !== 'string') requestFingerprint(response.data); // Reject non-JSON mock/adaptor values rather than silently drop them.
    return { ok: true, data };
  } catch {
    return { ok: false, reason: 'provider_invalid_json' };
  }
}
async function deadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Chain proof deadline exceeded')),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
