import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type GatewayRequestSignatureHeaders,
  signGatewayRequest,
} from '@steai/provider-kit';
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
  type SettleResponse,
  type VerifyResponse,
} from '@x402/core/types';
import { ExactStellarScheme } from '@x402/stellar/exact/server';

import type { AllConfigType } from '@/config/config.type';
import { StellarService } from '@/libs/stellar/stellar.service';
import type { X402Config } from './config/x402-config.type';

const DEFAULT_MAX_TIMEOUT_SECONDS = 120;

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
    } catch (error) {
      this.server = null;
      this.markUnavailable(
        error instanceof Error
          ? error.message
          : 'facilitator initialization failed',
      );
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
  ): Promise<PaymentRequired> {
    return await this.requireServer().createPaymentRequiredResponse(
      requirements,
      { url: resourceUrl, description, mimeType: 'application/json' },
      error,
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
    return await this.requireServer().settlePayment(
      paymentPayload,
      requirements,
    );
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
