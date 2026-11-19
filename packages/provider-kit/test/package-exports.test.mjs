import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

test("named ESM imports resolve through the package exports", async () => {
  const kit = await import("@zennomi/steai-provider-kit");
  assert.equal(typeof kit.verifyGatewayRequest, "function");
  assert.equal(typeof kit.signGatewayRequest, "function");
  assert.equal(kit.PROVIDER_SIGNATURE_HEADERS.signature, "X-Steai-Signature");
});

test("CommonJS require resolves through the package exports", () => {
  const kit = require("@zennomi/steai-provider-kit");
  assert.equal(typeof kit.verifyGatewayRequest, "function");
  assert.equal(typeof kit.bodyDigest, "function");
});
