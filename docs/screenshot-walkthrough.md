# Screenshot walkthrough — Stellar Testnet

Captioned screenshots of the demo, in the order of the [shot list](demo-script.md). Amounts are Testnet USDC. The Claude Desktop steps were captured on 25 November 2026 with `reviewer-llm-chat` at 0.022 USDC per successful call; the batch payout is from the 19 November [smoke test](week-4-test-report.md#sow-smoke-scenarios).

| Step | Screenshot | Caption |
| --- | --- | --- |
| 1 | [Gateway home page](https://files.catbox.moe/t1srup.png) | Buyers browse services in the [Service Explorer](https://steai.zenno.moe/services); agents get the same listings from the [public catalog API](https://api-steai.zenno.moe/v1/services) without a provider account. |
| 2 | [Provider checklist](https://files.catbox.moe/i8mald.png) · [Verified domain and active service](https://files.catbox.moe/m69124.png) · [New service form](https://files.catbox.moe/bayuk2.png) | Providers sign in with a Stellar wallet and verify their domain and payout wallet before listing a service. |
| 3 | [Listed price including fees](https://files.catbox.moe/t6kqra.png) | The listed total is the provider price plus the platform fee (10% of that price by default). |
| 4 | [Claude Desktop discovers the service](https://files.catbox.moe/cuyulv.png) | The agent finds the LLM service through the STEAI bridge. |
| 5 | [One paid answer](https://files.catbox.moe/dnz1yt.png) | Claude Desktop paid 0.022 USDC for one answer. |
| 6 | [Receipt screenshot](https://files.catbox.moe/coxiy6.png) | The same payment on [Stellar Expert](https://stellar.expert/explorer/testnet/tx/0fe0327f51cbdd6c0a60a296021d3c30a8e6a6de9b1183af074654d9ed5a59c7). |
| 7 | [Wallet before and after the outage call](https://files.catbox.moe/qf5jfw.png) | The outage service was no longer listed, so lookup failed before reaching the provider; the balance did not change. |
| 8 | [Call above the price limit](https://files.catbox.moe/ds3ugd.png) | A second call with `maxPrice` 0.001 was blocked before payment. |
| 9 | [Final wallet status](https://files.catbox.moe/du6tcb.png) | 0.022 USDC spent and nothing pending. |
| 10 | [Earnings before the Desktop call](https://files.catbox.moe/ydfdm1.png) · [Payout history](https://files.catbox.moe/nj2m3h.png) · [Provider share and platform fee](https://files.catbox.moe/0tyl12.png) | The provider sees each paid request with its share and the platform fee, separately from payouts. |
| 11 | [Two transfers in the 19 November batch](https://files.catbox.moe/1tbd2e.png) | One [batch payout](https://stellar.expert/explorer/testnet/tx/e01314096a5edae4714bf6d9f9e26200d1e795e844178f2bb922f9415b6c0da4) paid 0.060 USDC to one provider and 0.020 to the other. |
