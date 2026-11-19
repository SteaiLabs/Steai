# @zennomi/steai-provider-kit

Verify that a request to your API really comes from the **STEAI AI Service Gateway** (Stellar Testnet MVP). The gateway collects the agent's x402 USDC payment, signs the request it forwards to you, and only completes the payment when your API returns a successful JSON response.

- Gateway (testnet): `https://api-steai.zenno.moe`
- Provider guide: <https://steai.zenno.moe/docs/providers>
- Node.js ≥ 20, ESM `import` and CommonJS `require` both supported.

```sh
npm install @zennomi/steai-provider-kit
```

## 1. Get the gateway public key

```sh
curl -s https://api-steai.zenno.moe/v1/gateway/info
# { "signingPublicKey": "G...", "network": "stellar:testnet", ... }
```

Pin `signingPublicKey` in your configuration (for example `STEAI_GATEWAY_PUBLIC_KEY`). Do not fetch it on every request and never accept a key from the request itself.

## 2. Verify every paid request

The signature covers the HTTP method, the **path + query string**, a timestamp, the gateway request ID and the SHA-256 of the **exact raw body bytes**. Verify before parsing or acting on the body.

### Node.js `http`

```js
import { createServer } from "node:http";
import { verifyGatewayRequest } from "@zennomi/steai-provider-kit";

const gatewayPublicKey = process.env.STEAI_GATEWAY_PUBLIC_KEY;

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);

  const result = verifyGatewayRequest({
    gatewayPublicKey,
    method: req.method,
    url: new URL(req.url, "https://provider.example"), // only path + query are signed
    headers: req.headers,
    body,
  });
  if (!result.ok) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: result.reason }));
    return;
  }

  const input = JSON.parse(body.toString("utf8"));
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, echo: input, requestId: result.requestId }));
}).listen(8080);
```

### Express

Use `express.raw()` so the bytes you verify are the bytes the gateway signed (`express.json()` discards them).

```js
import express from "express";
import { verifyGatewayRequest } from "@zennomi/steai-provider-kit";

const app = express();

app.post("/echo", express.raw({ type: "*/*", limit: "1mb" }), (req, res) => {
  const result = verifyGatewayRequest({
    gatewayPublicKey: process.env.STEAI_GATEWAY_PUBLIC_KEY,
    method: req.method,
    url: new URL(req.originalUrl, "https://provider.example"),
    headers: req.headers,
    body: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
  });
  if (!result.ok) return res.status(401).json({ error: result.reason });

  const input = JSON.parse(req.body.toString("utf8"));
  res.json({ ok: true, echo: input, requestId: result.requestId });
});

app.listen(8080);
```

If a reverse proxy rewrites the path (for example strips `/api`), verify against the **original** path that you registered as the service endpoint URL.

### Result

`verifyGatewayRequest` returns `{ ok: true, requestId }` or `{ ok: false, reason }` where `reason` is one of `missing_signature_headers`, `gateway_key_mismatch`, `invalid_timestamp`, `invalid_skew_configuration`, `timestamp_out_of_range`, `invalid_signature_encoding`, `invalid_signature`, `invalid_gateway_key`.

Options: `maxSkewSeconds` (default **300**) bounds clock drift; keep your server clock synced (NTP). `now` (Unix seconds) is for tests.

`requestId` is stable for one paid gateway request. Use it to de-duplicate work: the gateway never charges twice for the same request, but network retries can deliver it more than once.

## Header contract

| Header | Value |
| --- | --- |
| `X-Steai-Key` | Gateway Stellar public key (`G...`) |
| `X-Steai-Timestamp` | Unix seconds |
| `X-Steai-Request-Id` | Gateway request ID |
| `X-Steai-Signature` | Base64 Ed25519 signature of the canonical request |

Canonical request (UTF-8, `\n`-joined):

```text
STEAI-SIG-V1
<UPPERCASE METHOD>
<path><?query>
<timestamp>
<request id>
<hex sha256 of raw body>
```

`createCanonicalRequest`, `bodyDigest` and `signGatewayRequest` are exported for tests and for other languages' reference implementations. `signGatewayRequest` needs the gateway secret: providers only ever need `verifyGatewayRequest`.

## Response rules (charge on success)

The gateway completes the agent's payment **only** when your endpoint returns HTTP 2xx with a JSON body (`application/json` or `application/*+json`) within the service timeout and the response size limit (1 MiB by default). Any non-2xx status, timeout, redirect, non-JSON or oversized response means the agent is **not charged** and you earn nothing for that request. Return a non-2xx status whenever you could not deliver a useful result.

## Domain ownership verification

Before services on a host can be published, the Provider Portal asks you to serve a token over HTTPS:

```text
GET https://<your-host>/.well-known/steai-verification.txt
steai-verification=<token from the portal>
```

Serve it as `text/plain`. Several tokens may be listed one per line. Keep it in place: it is only re-read when you ask the portal to verify again.

## License

MIT
