import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server';
import { createPaymentWrapper, createx402MCPClient } from '@x402/mcp';
import { createEd25519Signer } from '@x402/stellar';
import { ExactStellarScheme as ClientExactStellarScheme } from '@x402/stellar/exact/client';
import { ExactStellarScheme as ServerExactStellarScheme } from '@x402/stellar/exact/server';
import { z } from 'zod';

const network = 'stellar:testnet' as const;
const facilitatorUrl = process.env.X402_FACILITATOR_URL;
const payerSecret = required('PAYER_SECRET_KEY');
const payTo = required('GATEWAY_TREASURY_ADDRESS');
const asset = required('STELLAR_USDC_CONTRACT_ID');

if (!facilitatorUrl) {
  throw new Error('X402_FACILITATOR_URL is required');
}

async function main(): Promise<void> {
  const facilitator = new HTTPFacilitatorClient({
    url: facilitatorUrl,
    createAuthHeaders: async () => {
      const apiKey = process.env.X402_FACILITATOR_API_KEY;
      const auth = apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined;
      return { verify: auth, settle: auth, supported: auth };
    },
  });
  const resourceServer = new x402ResourceServer(facilitator).register(
    network,
    new ServerExactStellarScheme(),
  );
  await resourceServer.initialize();

  const accepts = await resourceServer.buildPaymentRequirements({
    scheme: 'exact',
    network,
    payTo,
    price: { amount: '10000', asset },
    maxTimeoutSeconds: 120,
  });
  const paid = createPaymentWrapper(resourceServer, {
    accepts,
    resource: {
      url: 'mcp://tool/premium_echo',
      description: 'A paid MCP echo tool',
      mimeType: 'application/json',
    },
  });

  const server = new McpServer({ name: 'steai-x402-spike', version: '0.1.0' });
  server.tool(
    'premium_echo',
    'Echo a message after an x402 payment',
    // The input schema makes the MCP SDK pass (args, extra) to the handler;
    // without it the payment wrapper never receives the _meta payment payload.
    { message: z.string() },
    paid(async (args) => ({
      content: [
        { type: 'text', text: JSON.stringify({ echoed: args.message }) },
      ],
    })),
  );

  const client = createx402MCPClient({
    name: 'steai-x402-spike-client',
    version: '0.1.0',
    schemes: [
      {
        network,
        client: new ClientExactStellarScheme(
          createEd25519Signer(payerSecret, network),
        ),
      },
    ],
    autoPayment: true,
    onPaymentRequested: () => true,
  });

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const result = await client.callTool('premium_echo', {
    message: 'hello from MCP',
  });

  console.log(JSON.stringify(result, null, 2));
  console.log('\nFindings:');
  console.log(
    '- x402/mcp wraps an MCP tool handler and retries through _meta payment payloads.',
  );
  console.log(
    '- InMemoryTransport works for the spike; stdio/HTTP transport can be added without changing the payment wrapper.',
  );
  console.log(
    '- Week 3 should use onPaymentRequested and spendControls for approval and budget limits.',
  );

  await client.close();
  await server.close();
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
