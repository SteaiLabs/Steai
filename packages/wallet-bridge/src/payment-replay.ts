import type { Keypair } from "@stellar/stellar-sdk";
import type { PaymentPayload, PaymentRequired } from "@x402/core/types";
import { decodePaymentSignatureHeader } from "@x402/core/http";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { TESTNET } from "./config.js";
import {
  callUrl,
  checkPayment,
  payloadSchema,
  publicAddress,
  validate,
} from "./gateway-contracts.js";
import { MAX_PAYMENT_HEADER } from "./gateway-http.js";
import { atomicWriteFile, BridgeError, readSafeFile } from "./safe-files.js";
import type { Reservation } from "./spend-ledger.js";

export type PaymentSigner = (
  required: PaymentRequired,
  key: Keypair,
) => Promise<PaymentPayload>;
/** The SDK only sees our pinned RPC and the single already-approved exact requirement. */
export const signExactPayment: PaymentSigner = async (required, key) => {
  const scheme = new ExactStellarScheme(
    createEd25519Signer(key.secret(), TESTNET.network),
    { url: TESTNET.rpcUrl },
  );
  const payload = await scheme.createPaymentPayload(2, required.accepts[0]);
  return {
    ...payload,
    resource: required.resource,
    accepted: required.accepts[0],
    ...(required.extensions ? { extensions: required.extensions } : {}),
  };
};
const artifactSchema = z
  .object({
    version: z.literal(1),
    reservationId: z.string().uuid(),
    serviceId: z.string().uuid(),
    bodyFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    binding: z
      .object({
        payer: publicAddress,
        gatewayUrl: z.string().max(2048),
        network: z.literal(TESTNET.network),
        asset: z.literal(TESTNET.usdcContractId),
      })
      .strict(),
    treasury: publicAddress,
    paymentHeader: z.string().min(1).max(MAX_PAYMENT_HEADER),
  })
  .strict();
export type ReplayArtifact = z.infer<typeof artifactSchema>;

export function validatePaymentPayload(
  value: unknown,
  row: Reservation,
  treasury: string,
): PaymentPayload {
  const payload = validate(payloadSchema, value);
  checkPayment(
    {
      x402Version: 2,
      resource: payload.resource ?? {
        url: callUrl(row.binding, row.serviceSlug),
      },
      accepts: [payload.accepted],
    },
    callUrl(row.binding, row.serviceSlug),
    row.amountAtomic,
    treasury,
  );
  return payload;
}
function artifact(value: unknown, row: Reservation): ReplayArtifact {
  const parsed = artifactSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.reservationId !== row.id ||
    parsed.data.serviceId !== row.serviceId ||
    parsed.data.bodyFingerprint !== row.bodyFingerprint ||
    !isDeepStrictEqual(parsed.data.binding, row.binding)
  )
    throw new BridgeError(
      "Invalid private replay material; no new authorization will be created.",
    );
  try {
    validatePaymentPayload(
      decodePaymentSignatureHeader(parsed.data.paymentHeader),
      row,
      parsed.data.treasury,
    );
  } catch {
    throw new BridgeError(
      "Invalid private replay material; no new authorization will be created.",
    );
  }
  return parsed.data;
}
function replayPath(home: string, row: Reservation): string {
  if (!z.string().uuid().safeParse(row.id).success)
    throw new BridgeError("Invalid reservation ID.");
  return join(home, `.payment-${row.id}.json`);
}
/** Exclusive, synced write before submission; contains no private seed or request body. */
export async function saveReplay(
  home: string,
  row: Reservation,
  paymentHeader: string,
  treasury: string,
): Promise<void> {
  if (!row.signingStartedAt || row.state !== "reserved")
    throw new BridgeError("Authorization was not durably started.");
  const value = artifact(
    {
      version: 1,
      reservationId: row.id,
      serviceId: row.serviceId,
      bodyFingerprint: row.bodyFingerprint,
      binding: row.binding,
      paymentHeader,
      treasury,
    },
    row,
  );
  const text = JSON.stringify(value) + "\n";
  if (Buffer.byteLength(text) > 100_000)
    throw new BridgeError("Private replay material exceeds safety bounds.");
  await atomicWriteFile(replayPath(home, row), text, undefined);
}
export async function loadReplay(
  home: string,
  row: Reservation,
): Promise<ReplayArtifact | undefined> {
  const text = await readSafeFile(replayPath(home, row), true, 100_000);
  if (text === undefined) return undefined;
  try {
    return artifact(JSON.parse(text), row);
  } catch {
    throw new BridgeError(
      "Invalid private replay material; no new authorization will be created.",
    );
  }
}
