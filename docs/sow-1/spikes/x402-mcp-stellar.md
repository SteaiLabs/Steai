# x402 MCP on Stellar Testnet

## Week 1 spike

`backend/src/scripts/spikes/x402-mcp.ts` creates an in-memory MCP server with one paid `premium_echo` tool. The tool is wrapped with `@x402/mcp` `createPaymentWrapper`; the client uses `createx402MCPClient` with the Stellar exact client scheme and `autoPayment` enabled.

Run it after setting `PAYER_SECRET_KEY`, `GATEWAY_TREASURY_ADDRESS`, `STELLAR_USDC_CONTRACT_ID`, and the facilitator variables:

```bash
pnpm --filter @steai/backend spike:x402-mcp
```

## Findings

- **Works in principle:** the MCP wrapper verifies the payment payload, executes the tool, and settles after the handler returns successfully.
- **Transport:** `InMemoryTransport` is sufficient for the spike. The payment metadata is carried in MCP request `_meta`, so stdio or Streamable HTTP can be introduced without changing the payment wrapper.
- **Approval and budgets:** Week 3 should use `onPaymentRequested` for human approval and `spendControls` / payment policies for per-call and aggregate limits.
- **Current scope:** the spike intentionally does not add MCP exposure to the provider gateway. The Week 1 HTTP gateway remains the source of truth for provider forwarding and request records.
- **Register paid tools with an input schema:** `McpServer.tool(name, description, handler)` without a schema calls the handler with only `extra`, so the payment wrapper reads the wrong argument and keeps returning 402 even after the client pays. Pass a zod shape (`{ message: z.string() }`) so the handler receives `(args, extra)`.
- **Build requirements through the resource server:** hand-written `accepts` with `extra: {}` fail with `Exact scheme requires areFeesSponsored to be true`. Use `resourceServer.buildPaymentRequirements(...)` so the facilitator's `areFeesSponsored` flag is included.
- **Live result (2026-12-08):** paid `premium_echo` call settled on Testnet, payer `GAC3…HB2M`, tx [`a2dcc2e9…213811d1`](https://stellar.expert/explorer/testnet/tx/a2dcc2e9211f0795ad76c60d7eb98a612e64240eaf88ec819723787a213811d1).
