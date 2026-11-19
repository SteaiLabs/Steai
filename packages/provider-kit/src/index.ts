import { Keypair } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

export const PROVIDER_SIGNATURE_HEADERS = {
  key: "X-Steai-Key",
  timestamp: "X-Steai-Timestamp",
  requestId: "X-Steai-Request-Id",
  signature: "X-Steai-Signature",
} as const;

/** Accepts Node.js `IncomingHttpHeaders` directly; repeated signature headers are rejected. */
export type GatewayRequestHeaders = Record<
  string,
  string | readonly string[] | undefined
>;

export type SignGatewayRequestInput = {
  secret: string;
  method: string;
  url: string | URL;
  body?: string | Uint8Array | null;
  requestId: string;
  timestamp?: number;
};

export type GatewayRequestSignatureHeaders = {
  [PROVIDER_SIGNATURE_HEADERS.key]: string;
  [PROVIDER_SIGNATURE_HEADERS.timestamp]: string;
  [PROVIDER_SIGNATURE_HEADERS.requestId]: string;
  [PROVIDER_SIGNATURE_HEADERS.signature]: string;
};

export type VerifyGatewayRequestInput = {
  gatewayPublicKey: string;
  method: string;
  url: string | URL;
  headers: GatewayRequestHeaders;
  body?: string | Uint8Array | null;
  maxSkewSeconds?: number;
  now?: number;
};

export type VerifyGatewayRequestResult =
  { ok: true; requestId: string } | { ok: false; reason: string };

function bodyBytes(body: string | Uint8Array | null | undefined): Uint8Array {
  if (body === undefined || body === null) {
    return new Uint8Array();
  }

  if (typeof body === "string") {
    return new TextEncoder().encode(body);
  }

  return body;
}

function requestPath(url: string | URL): string {
  const parsed = typeof url === "string" ? new URL(url) : url;
  return `${parsed.pathname || "/"}${parsed.search}`;
}

export function bodyDigest(body?: string | Uint8Array | null): string {
  return createHash("sha256").update(bodyBytes(body)).digest("hex");
}

export function createCanonicalRequest(input: {
  method: string;
  url: string | URL;
  timestamp: number;
  requestId: string;
  body?: string | Uint8Array | null;
}): string {
  return [
    "STEAI-SIG-V1",
    input.method.toUpperCase(),
    requestPath(input.url),
    String(input.timestamp),
    input.requestId,
    bodyDigest(input.body),
  ].join("\n");
}

function headerValue(
  headers: GatewayRequestHeaders,
  name: string,
): string | undefined {
  const expected = name.toLowerCase();
  const entry = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === expected,
  );
  const value = entry?.[1];
  if (value === undefined || typeof value === "string") {
    return value;
  }
  return value.length === 1 ? value[0] : undefined;
}

export function signGatewayRequest(
  input: SignGatewayRequestInput,
): GatewayRequestSignatureHeaders {
  const keypair = Keypair.fromSecret(input.secret);
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  const canonical = createCanonicalRequest({ ...input, timestamp });
  const signature = Buffer.from(
    keypair.sign(Buffer.from(canonical, "utf8")),
  ).toString("base64");

  return {
    [PROVIDER_SIGNATURE_HEADERS.key]: keypair.publicKey(),
    [PROVIDER_SIGNATURE_HEADERS.timestamp]: String(timestamp),
    [PROVIDER_SIGNATURE_HEADERS.requestId]: input.requestId,
    [PROVIDER_SIGNATURE_HEADERS.signature]: signature,
  };
}

export function verifyGatewayRequest(
  input: VerifyGatewayRequestInput,
): VerifyGatewayRequestResult {
  const key = headerValue(input.headers, PROVIDER_SIGNATURE_HEADERS.key);
  const timestampHeader = headerValue(
    input.headers,
    PROVIDER_SIGNATURE_HEADERS.timestamp,
  );
  const requestId = headerValue(
    input.headers,
    PROVIDER_SIGNATURE_HEADERS.requestId,
  );
  const signatureHeader = headerValue(
    input.headers,
    PROVIDER_SIGNATURE_HEADERS.signature,
  );

  if (!key || !timestampHeader || !requestId || !signatureHeader) {
    return { ok: false, reason: "missing_signature_headers" };
  }

  if (key !== input.gatewayPublicKey) {
    return { ok: false, reason: "gateway_key_mismatch" };
  }

  const timestamp = Number(timestampHeader);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const maxSkewSeconds = input.maxSkewSeconds ?? 300;

  if (!Number.isSafeInteger(timestamp)) {
    return { ok: false, reason: "invalid_timestamp" };
  }

  if (!Number.isFinite(maxSkewSeconds) || maxSkewSeconds < 0) {
    return { ok: false, reason: "invalid_skew_configuration" };
  }

  if (Math.abs(now - timestamp) > maxSkewSeconds) {
    return { ok: false, reason: "timestamp_out_of_range" };
  }

  let signature: Buffer;
  try {
    signature = Buffer.from(signatureHeader, "base64");
    if (signature.length !== 64) {
      return { ok: false, reason: "invalid_signature_encoding" };
    }
  } catch {
    return { ok: false, reason: "invalid_signature_encoding" };
  }

  try {
    const keypair = Keypair.fromPublicKey(input.gatewayPublicKey);
    const canonical = createCanonicalRequest({
      ...input,
      timestamp,
      requestId,
    });
    const valid = keypair.verify(
      Buffer.from(canonical, "utf8"),
      new Uint8Array(signature),
    );

    return valid
      ? { ok: true, requestId }
      : { ok: false, reason: "invalid_signature" };
  } catch {
    return { ok: false, reason: "invalid_gateway_key" };
  }
}
