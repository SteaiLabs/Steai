import { Keypair } from "@stellar/stellar-sdk";
import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from "@x402/core/http";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { loadConfig, resolveSteaiHome, type BridgeConfig } from "./config.js";
import {
  assertSpendingAllowed,
  atomicToDecimal,
  decimalToAtomic,
  SpendingLimitError,
  type LimitReason,
} from "./limits.js";
import { fingerprintBody } from "./request-fingerprint.js";
import { BridgeError, ensurePrivateHome, readSafeFile } from "./safe-files.js";
import { SpendLedger, type Reservation } from "./spend-ledger.js";
import {
  callSchema,
  callUrl,
  catalogSchema,
  checkPayment,
  checkService,
  explorerUrl,
  gatewayUrl,
  infoSchema,
  receiptSchema,
  requiredSchema,
  searchSchema,
  serviceSchema,
  statusSchema,
  validate,
  type CallInput,
  type GatewayInfo,
  type JsonValue,
  type SearchInput,
  type Service,
} from "./gateway-contracts.js";
import {
  bounded,
  GatewayHttpError,
  requestJson,
  type HttpResult,
} from "./gateway-http.js";
import {
  loadReplay,
  saveReplay,
  signExactPayment,
  validatePaymentPayload,
  type PaymentSigner,
} from "./payment-replay.js";

export type ServiceWithLimits = Service & {
  withinLimits: boolean;
  limitReason: LimitReason | "budget_unavailable" | null;
};
type OutcomeBase = {
  reservationId: string;
  amount: string;
  requestId?: string;
};
export type CallOutcome =
  | (OutcomeBase & {
      status: "success";
      charged: true;
      txHash: string;
      explorerUrl: string;
      result: JsonValue;
    })
  | (OutcomeBase & { status: "not_charged"; charged: false; reason: string })
  | (OutcomeBase & {
      status: "pending";
      charged: "unknown" | true;
      needsInputForReplay: boolean;
    });
export type GatewayDependencies = {
  fetch?: typeof fetch;
  signPayment?: PaymentSigner;
  requestTimeoutMs?: number;
  paidTimeoutMs?: number;
  signingTimeoutMs?: number;
  pollMs?: number;
  pollIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
};
function milliseconds(
  value: number | undefined,
  fallback: number,
  max: number,
  allowZero = false,
): number {
  const result = value ?? fallback;
  if (
    !Number.isSafeInteger(result) ||
    result < (allowZero ? 0 : 1) ||
    result > max
  )
    throw new BridgeError("Invalid client timeout configuration.");
  return result;
}
function safeError(error: unknown): BridgeError {
  return error instanceof BridgeError
    ? error
    : new BridgeError(
        "Gateway operation failed safely; inspect reservation status before retrying.",
      );
}
function bodySnapshot(input: JsonValue): { body: string; fingerprint: string } {
  const fingerprint = fingerprintBody(input);
  return { body: JSON.stringify(input), fingerprint };
}
function base(row: Reservation): OutcomeBase {
  return {
    reservationId: row.id,
    amount: atomicToDecimal(BigInt(row.amountAtomic)),
    ...(row.requestId ? { requestId: row.requestId } : {}),
  };
}
function pending(row: Reservation, needsInputForReplay = false): CallOutcome {
  if (row.state === "not_charged")
    return {
      ...base(row),
      status: "not_charged",
      charged: false,
      reason:
        row.resolution?.source === "unsent"
          ? "never_authorized"
          : "gateway_confirmed_not_charged",
    };
  return {
    ...base(row),
    status: "pending",
    charged: row.state === "charged" ? true : "unknown",
    needsInputForReplay,
  };
}

/** Catalog/provider content is untrusted data. Only gateway status and validated payment headers are evidence. */
export class GatewayClient {
  private readonly home: string;
  private readonly ledger: SpendLedger;
  private readonly fetcher: typeof fetch;
  private readonly signer: PaymentSigner;
  private readonly readMs: number;
  private readonly paidMs: number;
  private readonly signMs: number;
  private readonly pollMs: number;
  private readonly intervalMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  constructor(home: string, dependencies: GatewayDependencies = {}) {
    this.home = resolveSteaiHome(home);
    this.ledger = new SpendLedger(this.home);
    this.fetcher = dependencies.fetch ?? fetch;
    this.signer = dependencies.signPayment ?? signExactPayment;
    this.readMs = milliseconds(dependencies.requestTimeoutMs, 15_000, 180_000);
    this.paidMs = milliseconds(dependencies.paidTimeoutMs, 180_000, 180_000);
    this.signMs = milliseconds(dependencies.signingTimeoutMs, 60_000, 120_000);
    this.pollMs = milliseconds(dependencies.pollMs, 60_000, 60_000, true);
    this.intervalMs = milliseconds(dependencies.pollIntervalMs, 2000, 10_000);
    this.sleep =
      dependencies.sleep ??
      ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  }
  private async config(): Promise<BridgeConfig> {
    await ensurePrivateHome(this.home);
    const config = await loadConfig(this.home);
    if (!config) throw new BridgeError("Bridge is not initialized.");
    return config;
  }
  private async payer(config: BridgeConfig): Promise<Keypair> {
    try {
      const seed = await readSafeFile(join(this.home, "wallet.key"), true, 128);
      if (!seed) throw new Error();
      const key = Keypair.fromSecret(seed.trim());
      if (key.publicKey() !== config.address) throw new Error();
      return key;
    } catch {
      throw new BridgeError(
        "Private wallet is missing, unsafe or does not match configured payer.",
      );
    }
  }
  private async get(
    config: Pick<BridgeConfig, "gatewayUrl">,
    path: string,
  ): Promise<JsonValue> {
    const response = await requestJson(
      this.fetcher,
      gatewayUrl(config, path),
      { headers: { Accept: "application/json" } },
      this.readMs,
    );
    if (response.status !== 200)
      throw new BridgeError("Gateway lookup was not successful.");
    return response.body;
  }
  private async service(config: BridgeConfig, slug: string): Promise<Service> {
    callUrl(config, slug); // Validate before interpolating a path.
    const service = validate(
      serviceSchema,
      await this.get(config, `/v1/services/${encodeURIComponent(slug)}`),
    );
    if (service.slug !== slug)
      throw new BridgeError("Catalog service identity mismatch.");
    checkService(config, service);
    return service;
  }
  private async advisory(
    config: BridgeConfig,
    services: Service[],
    maxPrice?: string,
  ): Promise<ServiceWithLimits[]> {
    let summary: Awaited<ReturnType<SpendLedger["summary"]>>;
    try {
      summary = await this.ledger.summary();
    } catch {
      return services.map((service) => ({
        ...service,
        withinLimits: false,
        limitReason: "budget_unavailable",
      }));
    }
    return services.map((service) => {
      try {
        assertSpendingAllowed(
          config.limits,
          {
            amountAtomic: decimalToAtomic(service.totalPrice),
            category: service.category,
            ...(maxPrice === undefined
              ? {}
              : { maxPriceAtomic: decimalToAtomic(maxPrice, true) }),
          },
          {
            confirmedTodayAtomic: decimalToAtomic(summary.confirmedToday, true),
            reservedAtomic: decimalToAtomic(summary.reserved, true),
          },
        );
        return { ...service, withinLimits: true, limitReason: null };
      } catch (error) {
        return {
          ...service,
          withinLimits: false,
          limitReason:
            error instanceof SpendingLimitError
              ? error.reason
              : "budget_unavailable",
        };
      }
    });
  }
  async search(input: SearchInput = {}) {
    try {
      const options = searchSchema.safeParse(input);
      if (!options.success)
        throw new BridgeError("Invalid catalog search options.");
      const config = await this.config();
      const params = new URLSearchParams({
        limit: String(options.data.limit),
        page: String(options.data.page),
      });
      if (options.data.query) params.set("q", options.data.query);
      if (options.data.category) params.set("category", options.data.category);
      const catalog = validate(
        catalogSchema,
        await this.get(config, `/v1/services?${params}`),
      );
      for (const service of catalog.data) checkService(config, service);
      return {
        ...catalog,
        data: await this.advisory(config, catalog.data, options.data.maxPrice),
      };
    } catch (error) {
      throw safeError(error);
    }
  }
  async getService(slug: string): Promise<ServiceWithLimits> {
    try {
      const config = await this.config();
      return (
        await this.advisory(config, [await this.service(config, slug)])
      )[0];
    } catch (error) {
      throw safeError(error);
    }
  }
  async getInfo(): Promise<GatewayInfo> {
    try {
      return validate(
        infoSchema,
        await this.get(await this.config(), "/v1/gateway/info"),
      );
    } catch (error) {
      throw safeError(error);
    }
  }

  async callService(input: CallInput): Promise<CallOutcome> {
    let row: Reservation | undefined;
    let signingStarted = false;
    try {
      // Snapshot synchronously, before any await, so callers cannot mutate a reserved body.
      const parsed = validate(callSchema, {
        slug: input.slug,
        input: input.input,
        ...(input.maxPrice === undefined ? {} : { maxPrice: input.maxPrice }),
      });
      const { body } = bodySnapshot(parsed.input);
      const config = await this.config();
      const key = await this.payer(config);
      const service = await this.service(config, parsed.slug);
      const info = validate(
        infoSchema,
        await this.get(config, "/v1/gateway/info"),
      );
      if (info.status !== "available" || !info.treasuryAddress)
        throw new BridgeError("Gateway payment service is unavailable.");
      const expectedFee =
        (decimalToAtomic(service.price) * BigInt(info.platformFeeBps) + 9999n) /
        10000n;
      if (expectedFee !== decimalToAtomic(service.fee, true))
        throw new BridgeError(
          "Catalog fee does not match gateway configuration.",
        );
      row = await this.ledger.reserve({
        serviceId: service.id,
        serviceSlug: service.slug,
        category: service.category,
        price: service.totalPrice,
        input: JSON.parse(body),
        ...(parsed.maxPrice === undefined ? {} : { maxPrice: parsed.maxPrice }),
      });
      const challenge = await requestJson(
        this.fetcher,
        service.callUrl,
        { method: "POST", headers: this.headers(row), body },
        this.readMs,
      );
      if (challenge.status !== 402 || !challenge.paymentRequired)
        throw new BridgeError("Expected a valid x402 payment challenge.");
      let decoded: unknown;
      try {
        decoded = decodePaymentRequiredHeader(challenge.paymentRequired);
      } catch {
        throw new BridgeError("Malformed payment challenge.");
      }
      const required = validate(requiredSchema, decoded);
      if (
        !isDeepStrictEqual(required, validate(requiredSchema, challenge.body))
      )
        throw new BridgeError("Payment challenge body/header mismatch.");
      checkPayment(
        required,
        service.callUrl,
        row.amountAtomic,
        info.treasuryAddress,
      );
      // Re-check current listing immediately before authorization, not a cached search result.
      const fresh = await this.service(config, service.slug);
      if (
        fresh.id !== row.serviceId ||
        fresh.category.trim().toLowerCase() !== row.category ||
        decimalToAtomic(fresh.totalPrice).toString() !== row.amountAtomic
      )
        throw new BridgeError(
          "Service category or price changed before authorization.",
        );
      row = await this.ledger.beginSigning(row.id);
      signingStarted = true;
      const payload = validatePaymentPayload(
        await bounded(this.signer(structuredClone(required), key), this.signMs),
        row,
        info.treasuryAddress,
      );
      if (!isDeepStrictEqual(payload.accepted, required.accepts[0]))
        throw new BridgeError(
          "Signer returned different payment requirements.",
        );
      const header = encodePaymentSignatureHeader(payload);
      await saveReplay(this.home, row, header, info.treasuryAddress);
      return await this.sendSigned(row, header, body);
    } catch (error) {
      if (row) {
        if (!signingStarted) {
          try {
            await this.ledger.releaseUnsent(row.id, {
              confirmedNeverSignedOrSent: true,
            });
          } catch {
            return this.unknown(row);
          } // Durable beginSigning may have succeeded before an fsync acknowledgement failed.
        } else return this.unknown(row);
      }
      throw safeError(error);
    }
  }

  /** No new signing on restart. Confirmed request IDs use status only; unconfirmed admission requires the original body for exact replay. */
  async recover(
    reservationId: string,
    input?: JsonValue,
  ): Promise<CallOutcome> {
    let row: Reservation | undefined;
    try {
      const config = await this.config();
      await this.payer(config);
      row = await this.ledger.getReservation(reservationId);
      let body: string | undefined;
      if (input !== undefined) {
        const snapshot = bodySnapshot(input);
        if (snapshot.fingerprint !== row.bodyFingerprint)
          throw new BridgeError(
            "Recovery input does not match the reserved request.",
          );
        body = snapshot.body;
      }
      if (row.state === "not_charged") return pending(row);
      if (!row.signingStartedAt) {
        await this.ledger.releaseUnsent(row.id, {
          confirmedNeverSignedOrSent: true,
        });
        return pending(await this.ledger.getReservation(row.id));
      }
      if (row.requestId) return await this.poll(row);
      const replay = await loadReplay(this.home, row);
      if (!replay || body === undefined)
        return pending(row, !!replay && body === undefined);
      return await this.sendSigned(row, replay.paymentHeader, body);
    } catch (error) {
      throw safeError(error);
    }
  }
  private headers(
    row: Reservation,
    paymentHeader?: string,
  ): Record<string, string> {
    return {
      Accept: "application/json",
      "Content-Type": "application/json",
      "Idempotency-Key": row.idempotencyKey,
      "X-Steai-Result-Token": row.resultToken,
      ...(paymentHeader ? { "PAYMENT-SIGNATURE": paymentHeader } : {}),
    };
  }
  private async unknown(row: Reservation): Promise<CallOutcome> {
    try {
      const fresh = await this.ledger.getReservation(row.id);
      if (
        fresh.signingStartedAt &&
        ["reserved", "unknown"].includes(fresh.state)
      )
        await this.ledger.markUnknown(row.id);
      const current = await this.ledger.getReservation(row.id);
      let needsInput = false;
      try {
        needsInput =
          !current.requestId && !!(await loadReplay(this.home, current));
      } catch {
        /* Invalid material remains reserved. */
      }
      return pending(current, needsInput);
    } catch {
      return pending(row);
    }
  }
  private async sendSigned(
    row: Reservation,
    header: string,
    body: string,
  ): Promise<CallOutcome> {
    let response: HttpResult | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await requestJson(
          this.fetcher,
          callUrl(row.binding, row.serviceSlug),
          { method: "POST", headers: this.headers(row, header), body },
          this.paidMs,
        );
        break;
      } catch (error) {
        if (error instanceof GatewayHttpError && error.requestId)
          return this.poll(row, error.requestId);
        if (
          !(error instanceof GatewayHttpError) ||
          !error.transport ||
          attempt === 1
        )
          return this.unknown(row);
      }
    }
    if (!response) return this.unknown(row);
    await this.unknown(row);
    if (response.status === 200) {
      // Provider JSON may contain arbitrary charged/txHash fields. It is never evidence.
      if (!response.paymentResponse) return this.unknown(row);
      try {
        const receipt = validate(
          receiptSchema,
          decodePaymentResponseHeader(response.paymentResponse),
        );
        if (
          receipt.payer !== row.binding.payer ||
          (receipt.amount !== undefined && receipt.amount !== row.amountAtomic)
        )
          return this.unknown(row);
        return this.poll(row, response.requestId, {
          txHash: receipt.transaction,
          body: response.body,
        });
      } catch {
        return this.unknown(row);
      }
    }
    return this.poll(row, response.requestId);
  }
  private async poll(
    row: Reservation,
    provisionalRequestId?: string,
    direct?: { txHash: string; body: JsonValue },
  ): Promise<CallOutcome> {
    // Even unadmitted 429/503 responses carry IDs. Keep header hints out of the
    // durable row until a validated status GET confirms admission.
    const requestId = row.requestId ?? provisionalRequestId;
    if (!requestId) return this.unknown(row);
    const deadline = Date.now() + this.pollMs;
    const attempts = Math.floor(this.pollMs / this.intervalMs) + 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const response = await requestJson(
          this.fetcher,
          gatewayUrl(
            row.binding,
            `/v1/gateway/requests/${encodeURIComponent(requestId)}`,
          ),
          {
            headers: {
              Accept: "application/json",
              "X-Steai-Result-Token": row.resultToken,
            },
          },
          Math.min(this.readMs, Math.max(1, deadline - Date.now())),
        );
        if (response.status === 200) {
          const status = validate(statusSchema, response.body);
          if (status.requestId !== requestId) return this.unknown(row);
          if (!row.requestId) {
            await this.ledger.attachRequestId(row.id, requestId);
            row = await this.ledger.getReservation(row.id);
          }
          if (
            status.charged === true &&
            status.status === "settled" &&
            status.txHash
          ) {
            if (direct && direct.txHash !== status.txHash)
              return this.unknown(row);
            await this.ledger.recordGatewayOutcome(row.id, {
              source: "gateway",
              conclusive: true,
              requestId,
              charged: true,
              transactionHash: status.txHash,
            });
            const result = Object.hasOwn(status, "result")
              ? status.result
              : direct?.body;
            if (result !== undefined)
              return {
                ...base(row),
                status: "success",
                charged: true,
                txHash: status.txHash,
                explorerUrl: explorerUrl(status.txHash),
                result,
              };
            return pending(await this.ledger.getReservation(row.id));
          }
          if (
            status.charged === false &&
            [
              "provider_failed",
              "provider_timeout",
              "settle_failed",
              "expired",
            ].includes(status.status)
          ) {
            await this.ledger.recordGatewayOutcome(row.id, {
              source: "gateway",
              conclusive: true,
              requestId,
              charged: false,
            });
            return {
              ...base(row),
              status: "not_charged",
              charged: false,
              reason: status.status,
            };
          }
        }
      } catch {
        /* A timeout, missing status or malformed DTO is not evidence of non-payment. */
      }
      if (Date.now() >= deadline || attempt + 1 === attempts) break;
      await this.sleep(Math.min(this.intervalMs, deadline - Date.now()));
    }
    return this.unknown(row);
  }
}
