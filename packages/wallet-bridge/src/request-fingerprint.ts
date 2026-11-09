import { createHash } from "node:crypto";
import { BridgeError } from "./safe-files.js";

export const MAX_INPUT_BYTES = 65_536;
/** Matches the gateway's sorted-object JSON fingerprint, but rejects unbounded/non-JSON input. */
export function fingerprintBody(input: unknown): string {
  const hash = createHash("sha256");
  const visiting = new Set<object>();
  let bytes = 0;
  let nodes = 0;
  const fail = (): never => {
    throw new BridgeError(
      "Request body must be bounded JSON (64 KiB, depth 32).",
    );
  };
  const emit = (text: string) => {
    bytes += Buffer.byteLength(text);
    if (bytes > MAX_INPUT_BYTES) fail();
    hash.update(text);
  };
  const encode = (value: unknown, depth: number): void => {
    if (++nodes > 10_000 || depth > 32) fail();
    if (typeof value === "string") {
      if (value.length > MAX_INPUT_BYTES) fail();
      emit(JSON.stringify(value));
    } else if (
      value === null ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))
    ) {
      emit(JSON.stringify(value));
    } else if (typeof value === "object" && value !== null) {
      if (visiting.has(value) || Object.getOwnPropertySymbols(value).length)
        fail();
      visiting.add(value);
      const descriptors = Object.getOwnPropertyDescriptors(value);
      if (Array.isArray(value)) {
        if (value.length > 10_000 || Object.keys(value).length !== value.length)
          fail();
        emit("[");
        for (let index = 0; index < value.length; index++) {
          const item = descriptors[index];
          if (!item || !Object.hasOwn(item, "value")) fail();
          if (index) emit(",");
          encode(item.value, depth + 1);
        }
        emit("]");
      } else {
        if (Object.getPrototypeOf(value) !== Object.prototype) fail();
        const keys = Object.keys(descriptors).sort();
        if (keys.length > 10_000) fail();
        emit("{");
        keys.forEach((key, index) => {
          const item = descriptors[key];
          if (
            key.length > MAX_INPUT_BYTES ||
            !item.enumerable ||
            !Object.hasOwn(item, "value")
          )
            fail();
          if (index) emit(",");
          emit(JSON.stringify(key));
          emit(":");
          encode(item.value, depth + 1);
        });
        emit("}");
      }
      visiting.delete(value);
    } else fail();
  };
  try {
    encode(input, 0);
    return hash.digest("hex");
  } catch {
    return fail();
  }
}
