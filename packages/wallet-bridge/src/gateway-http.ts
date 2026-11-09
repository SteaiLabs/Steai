import { BridgeError } from "./safe-files.js";
import {
  assertBoundedJson,
  requestIdSchema,
  type JsonValue,
} from "./gateway-contracts.js";

export const MAX_RESPONSE_BYTES = 1_114_112;
export const MAX_PAYMENT_HEADER = 65_536;
/** Safe metadata only. Never retain raw responses, request headers or provider bodies on errors. */
export class GatewayHttpError extends BridgeError {
  constructor(
    readonly transport: boolean,
    readonly requestId?: string,
  ) {
    super(
      transport
        ? "Gateway transport failed or timed out."
        : "Gateway response is malformed or exceeds safety bounds.",
    );
  }
}
export type HttpResult = {
  status: number;
  body: JsonValue;
  requestId?: string;
  paymentRequired?: string;
  paymentResponse?: string;
};
export async function bounded<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new BridgeError("Operation deadline exceeded.")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function requestJson(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<HttpResult> {
  const controller = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let receivedHeaders = false;
  let requestId: string | undefined;
  try {
    return await bounded(
      (async () => {
        const response = await fetcher(url, {
          ...init,
          redirect: "error",
          signal: controller.signal,
          cache: "no-store",
        });
        receivedHeaders = true;
        if (response.redirected || (response.url && response.url !== url))
          throw new GatewayHttpError(false);
        reader = response.body?.getReader();
        const id = response.headers.get("X-Steai-Request-Id");
        if (id && requestIdSchema.safeParse(id).success)
          requestId = id.toLowerCase();
        if (
          !/^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(
            response.headers.get("Content-Type") ?? "",
          )
        )
          throw new GatewayHttpError(false, requestId);
        const length = response.headers.get("Content-Length");
        if (
          length !== null &&
          (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES)
        )
          throw new GatewayHttpError(false, requestId);
        const paymentRequired =
          response.headers.get("PAYMENT-REQUIRED") ?? undefined;
        const paymentResponse =
          response.headers.get("PAYMENT-RESPONSE") ?? undefined;
        if (
          [paymentRequired, paymentResponse].some(
            (v) => v !== undefined && v.length > MAX_PAYMENT_HEADER,
          )
        )
          throw new GatewayHttpError(false, requestId);
        if (!reader) throw new GatewayHttpError(false, requestId);
        let bytes = 0;
        const chunks: Uint8Array[] = [];
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > MAX_RESPONSE_BYTES)
            throw new GatewayHttpError(false, requestId);
          chunks.push(chunk.value);
        }
        const body: unknown = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            Buffer.concat(chunks),
          ),
        );
        assertBoundedJson(body);
        return {
          status: response.status,
          body,
          ...(requestId ? { requestId } : {}),
          ...(paymentRequired ? { paymentRequired } : {}),
          ...(paymentResponse ? { paymentResponse } : {}),
        };
      })(),
      timeoutMs,
    );
  } catch {
    throw new GatewayHttpError(!receivedHeaders, requestId);
  } finally {
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}
