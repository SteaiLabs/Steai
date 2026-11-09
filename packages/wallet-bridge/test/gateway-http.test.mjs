import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GatewayHttpError,
  MAX_RESPONSE_BYTES,
  requestJson,
} from "../dist/gateway-http.js";

const url = "http://localhost:3000/v1/services";
const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const headers = {
  "Content-Type": "application/json",
  "X-Steai-Request-Id": id,
};

test("bounds decoded stream bytes regardless of declared content length", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode("x".repeat(MAX_RESPONSE_BYTES + 1)),
      );
    },
  });
  await assert.rejects(
    requestJson(
      async () =>
        new Response(stream, {
          headers: { ...headers, "Content-Length": "1" },
        }),
      url,
      {},
      100,
    ),
    (e) => e instanceof GatewayHttpError && !e.transport && e.requestId === id,
  );
});

test("response deadline covers headers and body; uncooperative fetch cannot hang the call", async () => {
  let signal;
  const start = Date.now();
  await assert.rejects(
    requestJson(
      async (_url, init) => {
        signal = init.signal;
        return new Promise(() => {});
      },
      url,
      {},
      5,
    ),
    (e) => e.transport,
  );
  assert.ok(signal.aborted);
  assert.ok(Date.now() - start < 1000);
  await assert.rejects(
    requestJson(
      async () => new Response(new ReadableStream({}), { headers }),
      url,
      {},
      5,
    ),
    (e) => !e.transport && e.requestId === id,
  );
});

test("content type, syntax, nesting and oversized headers fail without disclosing input", async () => {
  for (const response of [
    new Response("SECRET", {
      headers: { ...headers, "Content-Type": "text/html" },
    }),
    new Response("SECRET", { headers }),
    new Response("[".repeat(40) + "0" + "]".repeat(40), { headers }),
    new Response("{}", {
      headers: { ...headers, "PAYMENT-RESPONSE": "S".repeat(65_537) },
    }),
    new Response("{}", {
      headers: { ...headers, "Content-Length": String(MAX_RESPONSE_BYTES + 1) },
    }),
  ])
    await assert.rejects(
      requestJson(async () => response, url, {}, 100),
      (e) => e instanceof GatewayHttpError && !e.message.includes("SECRET"),
    );
});

test("redirect:error is enforced and redirected/wrong URL responses are refused", async () => {
  for (const attributes of [
    { redirected: true },
    { url: "https://evil.example/secret" },
  ]) {
    const response = new Response("{}", { headers });
    for (const [key, value] of Object.entries(attributes))
      Object.defineProperty(response, key, { value });
    await assert.rejects(
      requestJson(
        async (_url, init) => {
          assert.equal(init.redirect, "error");
          return response;
        },
        url,
        {},
        100,
      ),
      GatewayHttpError,
    );
  }
});
