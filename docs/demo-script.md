# Loom demo script (< 5 minutes) and client checklist

Audience: a non-technical reviewer. Goal: show the full loop on Stellar Testnet — a provider lists a service, an agent discovers it, pays per request in USDC (only on success), and providers get a batch payout — with Stellar Expert links as proof.

## Before recording (10 min, not recorded)

- Browser tabs: <https://steai.zenno.moe>, <https://steai.zenno.moe/services/llm-chat>, Provider Portal signed in with Freighter (Earnings page), a Stellar Expert tab.
- Claude Desktop (or Cursor) with the bridge installed and funded (see the checklist below); `wallet_status` shows ≥ 0.2 USDC and limits 0.05 per call / 0.50 per day.
- Close unrelated apps and notifications; zoom the browser to 110–125%.

## Script

| Time | Screen | Say |
| --- | --- | --- |
| 0:00–0:25 | Home page | "AI agents need many paid services — LLMs, search, data — and each one wants its own account and card. Steai gives an agent **one Stellar wallet** that pays any listed service per request in USDC, and gives small API providers a way to sell to agents without building billing. Everything here runs on Stellar Testnet." |
| 0:25–1:10 | Provider Portal → Services, Domains, New service form | "A provider signs in with a Stellar wallet — no password. They prove they own their API domain, then list a service: description, input and output format, a fixed USDC price and the wallet to be paid. Publishing takes a few minutes." Show the active `llm-chat` service. |
| 1:10–1:40 | Service Explorer → `llm-chat` detail | "Agents and developers see every active service with one total price: the provider's 0.02 USDC plus a 10% platform fee, 0.022 USDC. The catalog is also published as OpenAPI and x402 Bazaar so any agent framework can use it." |
| 1:40–3:00 | Claude Desktop | Type: *"Search STEAI services for an LLM, show me its price, then use llm-chat to explain in one sentence what Stellar is."* Then: *"Now call demo-provider-outage with {"message":"test"}."* Then: *"Show my STEAI wallet status."* Say: "The agent found the service, paid 0.022 USDC from its own wallet — no XLM needed, fees are sponsored — and got the answer. When the provider fails, the agent is **not charged**. Spending limits run locally: price per call, a daily budget and allowed categories." |
| 3:00–3:30 | Claude Desktop | Type: *"Call llm-chat with maxPrice 0.001."* Say: "Over the limit, the call is blocked before anything is signed." |
| 3:30–4:10 | Stellar Expert (payment tx from Claude's answer), then Provider Portal → Earnings | "Every payment is a real Stellar transaction. The provider sees each paid request with their share and the platform fee, their pending balance, and payouts. A background worker pays all providers in batches — here one transaction paid two providers." Open the [batch payout](https://stellar.expert/explorer/testnet/tx/e01314096a5edae4714bf6d9f9e26200d1e795e844178f2bb922f9415b6c0da4). |
| 4:10–4:45 | `docs/architecture` page, then `docs/week-4-test-report.md` | "Payments use the open x402 standard through OpenZeppelin Channels; agents connect through MCP. Our smoke tests cover successful calls, failed calls not charged, duplicates not charged twice, over-budget blocks, batch payouts and reconciliation — each with Stellar Expert links." |
| 4:45–5:00 | Home page | "Testnet MVP is live at steai.zenno.moe. Next: beta testers, more services and a mainnet plan." |

Tips: if a call returns *pending*, say "the result is being confirmed — the agent recovers it with the same reservation, never paying twice" and ask Claude to recover it with the reservation ID.

## Claude Desktop / Cursor checklist

Record the result of each step (screenshot or tick) in [evidence.md](evidence.md).

1. **Install** — Node.js 24+, then:
   ```sh
   npx -y @zennomi/steai-wallet-bridge@0.1.0 init --gateway https://api-steai.zenno.moe \
     --client claude --max-per-call 0.05 --daily-budget 0.50     # or --client cursor
   ```
   (Before npm publication: build from a checkout and use the printed absolute paths, see [onboarding-agent.md](onboarding-agent.md).)
2. **Fund** — send ≥ 0.2 Testnet USDC to the printed address ([Circle faucet](https://faucet.circle.com/) or `testnet:fund-usdc`).
3. **Restart** the client; the `steai` MCP server shows four tools: `search_services`, `get_service`, `call_service`, `wallet_status`.
4. **Discover** — "Search STEAI services" lists `demo-echo`, `llm-chat`, `demo-provider-outage` with total prices.
5. **Pay** — "Call demo-echo with {"message":"hello"}" → success, 0.011 USDC, Stellar Expert link opens a successful transaction.
6. **LLM** — "Use llm-chat to answer: what is x402?" → answer text, 0.022 USDC.
7. **Failure not charged** — "Call demo-provider-outage" → `not_charged`; wallet balance unchanged.
8. **Limit blocks** — `npx -y @zennomi/steai-wallet-bridge@0.1.0 limits --max-per-call 0.01`, restart not needed; "Call llm-chat …" → blocked by maximum price per call. Restore with `limits --max-per-call 0.05`.
9. **Wallet status** — confirmed today equals the sum of successful calls; reserved 0.
10. **Earnings** — after ≤ 10 minutes the provider's Earnings page shows the requests and a payout transaction.
