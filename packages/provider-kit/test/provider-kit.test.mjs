import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import {
  createCanonicalRequest,
  signGatewayRequest,
  verifyGatewayRequest,
} from "../dist/index.js";

const gateway = Keypair.random();
const request = {
  method: "post",
  url: "https://provider.example/echo?b=2&a=1",
  body: '{"hello":"world"}',
  requestId: "request-123",
  timestamp: 1_700_000_000,
};

function headersFor(overrides = {}) {
  return {
    ...signGatewayRequest({
      secret: gateway.secret(),
      ...request,
    }),
    ...overrides,
  };
}

test("creates the documented canonical request", () => {
  assert.equal(
    createCanonicalRequest(request),
    "STEAI-SIG-V1\nPOST\n/echo?b=2&a=1\n1700000000\nrequest-123\n" +
      "93a23971a914e5eacbf0a8d25154cda309c3c1c72fbb9914d47c60f3cb681588",
  );
});

test("signs and verifies a request", () => {
  const result = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    headers: headersFor(),
    now: request.timestamp,
  });

  assert.deepEqual(result, { ok: true, requestId: request.requestId });
});

test("rejects a tampered body", () => {
  const result = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    body: '{"hello":"tampered"}',
    headers: headersFor(),
    now: request.timestamp,
  });

  assert.deepEqual(result, { ok: false, reason: "invalid_signature" });
});

test("rejects a signature from another key", () => {
  const other = Keypair.random();
  const result = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    headers: signGatewayRequest({
      secret: other.secret(),
      ...request,
    }),
    now: request.timestamp,
  });

  assert.deepEqual(result, { ok: false, reason: "gateway_key_mismatch" });
});

test("rejects a stale timestamp", () => {
  const result = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    headers: headersFor(),
    now: request.timestamp + 301,
  });

  assert.deepEqual(result, { ok: false, reason: "timestamp_out_of_range" });
});

test("accepts single-value header arrays and rejects repeated ones", () => {
  const headers = headersFor();
  const single = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    headers: {
      ...headers,
      "X-Steai-Signature": [headers["X-Steai-Signature"]],
    },
    now: request.timestamp,
  });
  assert.deepEqual(single, { ok: true, requestId: request.requestId });

  const repeated = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    headers: {
      ...headers,
      "X-Steai-Signature": [headers["X-Steai-Signature"], "x"],
    },
    now: request.timestamp,
  });
  assert.deepEqual(repeated, {
    ok: false,
    reason: "missing_signature_headers",
  });
});

test("rejects missing headers", () => {
  const result = verifyGatewayRequest({
    gatewayPublicKey: gateway.publicKey(),
    ...request,
    headers: {},
    now: request.timestamp,
  });

  assert.deepEqual(result, { ok: false, reason: "missing_signature_headers" });
});
