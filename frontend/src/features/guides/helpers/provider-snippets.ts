/** Published provider verification library (packages/provider-kit). */
export const PROVIDER_KIT_PACKAGE = "@zennomi/steai-provider-kit";

/** Circle's classic USDC issuer on Stellar Testnet. */
export const USDC_TESTNET_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export const providerVerifyExample = `import { createServer } from "node:http";
import { verifyGatewayRequest } from "${PROVIDER_KIT_PACKAGE}";

const gatewayPublicKey = process.env.STEAI_GATEWAY_PUBLIC_KEY;

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);

  const check = verifyGatewayRequest({
    gatewayPublicKey,
    method: req.method,
    url: new URL(req.url, "https://provider.example"), // path + query are signed
    headers: req.headers,
    body
  });
  if (!check.ok) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: check.reason }));
  }

  const input = JSON.parse(body.toString("utf8"));
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, echo: input, requestId: check.requestId }));
}).listen(8080);`;
