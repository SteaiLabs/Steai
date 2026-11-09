import { StrKey } from "@stellar/stellar-sdk";
import type { PaymentRequired } from "@x402/core/types";
import { z } from "zod";
import { TESTNET, type BridgeConfig } from "./config.js";
import { decimalToAtomic, MAX_ATOMIC_AMOUNT } from "./limits.js";
import { BridgeError } from "./safe-files.js";

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
    z.array(jsonValue),
    z.record(z.string(), jsonValue),
  ]),
);
export const publicAddress = z.string().refine(StrKey.isValidEd25519PublicKey);
export const requestIdSchema = z.string().uuid();
export const hashSchema = z
  .string()
  .regex(/^[a-fA-F0-9]{64}$/)
  .transform((v) => v.toLowerCase());
const decimal = z
  .string()
  .max(24)
  .refine((v) => {
    try {
      decimalToAtomic(v, true);
      return true;
    } catch {
      return false;
    }
  });
const slug = z
  .string()
  .min(1)
  .max(100)
  .refine((v) => !/[\x00-\x1f\x7f]/.test(v) && v !== "." && v !== "..");
export const searchSchema = z
  .object({
    query: z.string().max(200).optional(),
    category: z.string().max(50).optional(),
    maxPrice: decimal.optional(),
    limit: z.number().int().min(1).max(100).default(20),
    page: z.number().int().min(1).max(1_000_000).default(1),
  })
  .strict();
export const callSchema = z
  .object({ slug, input: jsonValue, maxPrice: decimal.optional() })
  .strict();
export const serviceSchema = z.object({
  id: z.string().uuid(),
  slug,
  name: z.string().max(100),
  description: z.string().max(10_000),
  category: z.string().max(50),
  inputFormat: z.record(z.string(), jsonValue),
  outputFormat: z.record(z.string(), jsonValue),
  price: decimal,
  fee: decimal,
  totalPrice: decimal,
  callUrl: z.string().max(2048),
  network: z.literal(TESTNET.network),
  asset: z.literal("USDC"),
  updatedAt: z.string().datetime(),
  stats: z.object({
    successfulCalls30d: z.number().int().nonnegative().safe(),
    successRate30d: z.number().min(0).max(100).nullable(),
    lastSuccessAt: z.string().datetime().nullable(),
  }),
});
export const catalogSchema = z.object({
  data: z.array(serviceSchema).max(100),
  pagination: z.object({
    limit: z.number().int().min(1).max(100),
    currentPage: z.number().int().positive(),
    nextPage: z.number().int().positive().optional(),
    previousPage: z.number().int().positive().optional(),
    totalRecords: z.number().int().nonnegative().safe(),
    totalPages: z.number().int().nonnegative().safe(),
  }),
});
export const infoSchema = z.object({
  network: z.literal(TESTNET.network),
  paymentAsset: z.literal(TESTNET.usdcContractId),
  treasuryAddress: publicAddress.nullable(),
  signingPublicKey: publicAddress.nullable(),
  platformFeeBps: z.number().int().min(0).max(10_000),
  status: z.enum(["available", "unavailable"]),
});
export const requirementsSchema = z
  .object({
    scheme: z.literal("exact"),
    network: z.literal(TESTNET.network),
    asset: z.literal(TESTNET.usdcContractId),
    amount: z
      .string()
      .regex(/^[1-9]\d{0,18}$/)
      .refine(
        (v) => /^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= MAX_ATOMIC_AMOUNT,
      ),
    payTo: publicAddress,
    maxTimeoutSeconds: z.number().int().min(1).max(120),
    extra: z.object({ areFeesSponsored: z.literal(true) }).catchall(jsonValue),
  })
  .strict();
const resourceSchema = z
  .object({
    url: z.string().max(2048),
    description: z.string().max(10_000).optional(),
    mimeType: z.string().max(128).optional(),
    serviceName: z.string().max(100).optional(),
    tags: z.array(z.string().max(100)).max(100).optional(),
    iconUrl: z.string().max(2048).optional(),
  })
  .strict();
export const requiredSchema = z
  .object({
    x402Version: z.literal(2),
    error: z.string().max(1000).optional(),
    resource: resourceSchema,
    accepts: z.array(requirementsSchema).length(1),
    extensions: z.record(z.string(), jsonValue).optional(),
  })
  .strict();
export const payloadSchema = z
  .object({
    x402Version: z.literal(2),
    accepted: requirementsSchema,
    resource: resourceSchema.optional(),
    payload: z
      .object({
        transaction: z
          .string()
          .min(4)
          .max(48_000)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/),
      })
      .strict(),
    extensions: z.record(z.string(), jsonValue).optional(),
  })
  .strict();
export const receiptSchema = z.object({
  success: z.literal(true),
  payer: publicAddress,
  transaction: hashSchema,
  network: z.literal(TESTNET.network),
  amount: z
    .string()
    .regex(/^[1-9]\d{0,18}$/)
    .optional(),
});
export const statusSchema = z
  .object({
    requestId: requestIdSchema,
    status: z.enum([
      "created",
      "verified",
      "forwarded",
      "settled",
      "provider_failed",
      "provider_timeout",
      "settling",
      "settle_unknown",
      "settle_failed",
      "expired",
      "unknown",
    ]),
    charged: z.union([z.boolean(), z.literal("unknown")]),
    txHash: hashSchema.nullable(),
    explorerUrl: z.string().max(2048).nullable(),
    result: jsonValue.optional(),
  })
  .strict();
export type Service = z.infer<typeof serviceSchema>;
export type GatewayInfo = z.infer<typeof infoSchema>;
export type SearchInput = z.input<typeof searchSchema>;
export type CallInput = z.infer<typeof callSchema>;

/** Applied before recursive schemas: input/output JSON is data, never executable instructions. */
export function assertBoundedJson(value: unknown): asserts value is JsonValue {
  let nodes = 0;
  const visit = (item: unknown, depth: number): void => {
    if (++nodes > 50_000 || depth > 32)
      throw new BridgeError("Gateway JSON is too complex.");
    if (
      item === null ||
      typeof item === "string" ||
      typeof item === "boolean" ||
      (typeof item === "number" && Number.isFinite(item))
    )
      return;
    if (typeof item !== "object")
      throw new BridgeError("Invalid gateway JSON.");
    if (
      !Array.isArray(item) &&
      Object.getPrototypeOf(item) !== Object.prototype
    )
      throw new BridgeError("Invalid gateway JSON.");
    for (const child of Object.values(item)) visit(child, depth + 1);
  };
  visit(value, 0);
}
export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  assertBoundedJson(value);
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new BridgeError(
      "Invalid gateway data or unsupported payment policy.",
    );
  return parsed.data;
}
export function gatewayUrl(
  config: Pick<BridgeConfig, "gatewayUrl">,
  path: string,
): string {
  const base = new URL(config.gatewayUrl);
  const url = new URL(config.gatewayUrl + path);
  if (url.origin !== base.origin || url.username || url.password || url.hash)
    throw new BridgeError("Gateway origin mismatch.");
  return url.href;
}
export function callUrl(
  config: Pick<BridgeConfig, "gatewayUrl">,
  serviceSlug: string,
): string {
  if (!slug.safeParse(serviceSlug).success)
    throw new BridgeError("Invalid service slug.");
  return gatewayUrl(
    config,
    `/v1/gateway/services/${encodeURIComponent(serviceSlug)}/call`,
  );
}
export function checkService(config: BridgeConfig, service: Service): void {
  if (
    service.callUrl !== callUrl(config, service.slug) ||
    decimalToAtomic(service.price) + decimalToAtomic(service.fee, true) !==
      decimalToAtomic(service.totalPrice)
  )
    throw new BridgeError("Catalog URL or total price is inconsistent.");
}
export function checkPayment(
  required: PaymentRequired,
  expectedUrl: string,
  amountAtomic: string,
  treasury: string,
): void {
  const checked = validate(requiredSchema, required);
  if (
    checked.resource.url !== expectedUrl ||
    checked.accepts[0].amount !== amountAtomic ||
    checked.accepts[0].payTo !== treasury
  )
    throw new BridgeError(
      "Payment requirements changed or do not match the approved service.",
    );
}
export function explorerUrl(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}
