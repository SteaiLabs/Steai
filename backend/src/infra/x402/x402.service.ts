import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Keypair } from '@stellar/stellar-sdk';
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';
import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server';
import {
  type PaymentPayload,
  type PaymentRequired,
  type PaymentRequirements,
  type ResourceInfo,
  type SettleResponse,
  type VerifyResponse,
} from '@x402/core/types';
import { ExactStellarScheme } from '@x402/stellar/exact/server';
import {
  type GatewayRequestSignatureHeaders,
  signGatewayRequest,
} from '@zennomi/steai-provider-kit';

import type { AllConfigType } from '@/config/config.type';
import {
  decodeEnvelope,
  extractTransferAuth,
  type PaymentAuth,
} from '@/infra/stellar/payment-auth';
import { StellarService } from '@/infra/stellar/stellar.service';
import type { X402Config } from './config/x402-config.type';

const DEFAULT_MAX_TIMEOUT_SECONDS = 120;

export class SettlementTimeoutError extends Error {
  readonly charged = 'unknown' as const;
  constructor() {
    super('Settlement deadline exceeded; on-chain outcome is unknown');
    this.name = 'SettlementTimeoutError';
  }
}

@Injectable()
export class X402Service {
  private readonly logger = new Logger(X402Service.name);
  private readonly config: X402Config;
  private server: x402ResourceServer | null = null;
  private available = false;
  private unavailableReason = 'x402 is not configured';
  private gatewayPublicKey = '';

  constructor(
    configService: ConfigService<AllConfigType>,
    private readonly stellarService: StellarService,
  ) {
    this.config = configService.getOrThrow<X402Config>('x402', {
      infer: true,
    });
  }

  async onModuleInit(): Promise<void> {
    if (
      !this.config.gatewayTreasuryAddress ||
      !this.config.gatewaySigningSecret ||
      !this.config.facilitatorApiKey
    ) {
      this.markUnavailable('x402 gateway credentials are not configured');
      return;
    }

    try {
      this.gatewayPublicKey = Keypair.fromSecret(
        this.config.gatewaySigningSecret,
      ).publicKey();
      const authHeaders = {
        Authorization: `Bearer ${this.config.facilitatorApiKey}`,
      };
      const facilitator = new HTTPFacilitatorClient({
        url: this.config.facilitatorUrl,
        timeoutMs: this.config.facilitatorTimeoutMs,
        createAuthHeaders: async () => ({
          verify: authHeaders,
          settle: authHeaders,
          supported: authHeaders,
        }),
      });

      this.server = new x402ResourceServer(facilitator).register(
        this.config.network,
        new ExactStellarScheme(),
      );
      await this.server.initialize();
      this.available = true;
      this.unavailableReason = '';
    } catch {
      this.server = null;
      this.markUnavailable('facilitator initialization failed');
    }
  }

  isAvailable(): boolean {
    return this.available && this.server !== null;
  }

  getUnavailableReason(): string {
    return this.unavailableReason;
  }

  get network(): X402Config['network'] {
    return this.config.network;
  }

  get gatewayTreasuryAddress(): string | undefined {
    return this.config.gatewayTreasuryAddress;
  }

  get gatewayPublicSigningKey(): string {
    return this.gatewayPublicKey;
  }

  get platformFeeBps(): number {
    return this.config.platformFeeBps;
  }

  get maxResponseBytes(): number {
    return this.config.maxResponseBytes;
  }

  get allowInsecureProviderUrls(): boolean {
    return this.config.allowInsecureProviderUrls;
  }

  decodePaymentSignature(header: string): PaymentPayload {
    return decodePaymentSignatureHeader(header);
  }

  extractPaymentAuth(payload: PaymentPayload): PaymentAuth {
    try {
      if (
        payload.x402Version !== 2 ||
        payload.accepted.scheme !== 'exact' ||
        payload.accepted.network !== 'stellar:testnet' ||
        this.config.network !== 'stellar:testnet' ||
        payload.accepted.asset !== this.stellarService.usdcContractId ||
        payload.accepted.payTo !== this.requireTreasuryAddress() ||
        typeof payload.payload.transaction !== 'string'
      ) {
        throw new Error();
      }
      const tx = decodeEnvelope(
        payload.payload.transaction,
        this.stellarService.networkPassphrase,
      );
      if (tx.operations.length !== 1) throw new Error();
      const auth = extractTransferAuth(
        tx,
        this.stellarService.usdcContractId,
        this.stellarService.networkPassphrase,
      );
      if (
        auth.payTo !== payload.accepted.payTo ||
        auth.amount !== payload.accepted.amount
      )
        throw new Error();
      return auth;
    } catch {
      // SDK parse errors can include the original signed credentials: never expose them.
      throw new BadRequestException(
        'Invalid exact Stellar payment authorization',
      );
    }
  }

  signProviderRequest(
    method: string,
    url: string,
    body: string,
    requestId: string,
  ): GatewayRequestSignatureHeaders {
    if (!this.config.gatewaySigningSecret) {
      throw new ServiceUnavailableException(
        'Gateway signing key is not configured',
      );
    }

    return signGatewayRequest({
      secret: this.config.gatewaySigningSecret,
      method,
      url,
      body,
      requestId,
    });
  }

  async buildRequirements(totalAtomic: string): Promise<PaymentRequirements[]> {
    return await this.requireServer().buildPaymentRequirements({
      scheme: 'exact',
      network: this.config.network,
      payTo: this.requireTreasuryAddress(),
      price: {
        amount: totalAtomic,
        asset: this.stellarService.usdcContractId,
      },
      maxTimeoutSeconds: DEFAULT_MAX_TIMEOUT_SECONDS,
    });
  }

  async createPaymentRequired(
    requirements: PaymentRequirements[],
    resourceUrl: string,
    description: string,
    error?: string,
    extensions?: Record<string, unknown>,
    metadata: Pick<ResourceInfo, 'serviceName' | 'tags'> = {},
  ): Promise<PaymentRequired> {
    return await this.requireServer().createPaymentRequiredResponse(
      requirements,
      {
        url: resourceUrl,
        description,
        mimeType: 'application/json',
        ...metadata,
      },
      error,
      extensions,
    );
  }

  encodePaymentRequired(paymentRequired: PaymentRequired): string {
    return encodePaymentRequiredHeader(paymentRequired);
  }

  encodePaymentResponse(settlement: SettleResponse): string {
    return encodePaymentResponseHeader(settlement);
  }

  async verifyPayment(
    paymentPayload: PaymentPayload,
    requirements: PaymentRequirements,
  ): Promise<VerifyResponse> {
    return await this.requireServer().verifyPayment(
      paymentPayload,
      requirements,
    );
  }

  async settlePayment(
    paymentPayload: PaymentPayload,
    requirements: PaymentRequirements,
  ): Promise<SettleResponse> {
    const server = this.requireServer();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        server.settlePayment(paymentPayload, requirements),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new SettlementTimeoutError()),
            this.config.settleTimeoutMs,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    // Timing out does NOT cancel a submitted payment. Callers must recover on-chain.
  }

  findMatchingRequirements(
    requirements: PaymentRequirements[],
    paymentPayload: PaymentPayload,
  ): PaymentRequirements | undefined {
    return this.requireServer().findMatchingRequirements(
      requirements,
      paymentPayload,
    );
  }

  calculateFee(providerAmount: bigint): bigint {
    return (
      (providerAmount * BigInt(this.config.platformFeeBps) + 9_999n) / 10_000n
    );
  }

  private requireServer(): x402ResourceServer {
    if (!this.server || !this.available) {
      throw new ServiceUnavailableException(this.unavailableReason);
    }

    return this.server;
  }

  private requireTreasuryAddress(): string {
    if (!this.config.gatewayTreasuryAddress) {
      throw new ServiceUnavailableException(
        'Gateway treasury is not configured',
      );
    }

    return this.config.gatewayTreasuryAddress;
  }

  private markUnavailable(reason: string): void {
    this.available = false;
    this.unavailableReason = reason;
    this.logger.warn(`x402 unavailable: ${reason}`);
  }
}
