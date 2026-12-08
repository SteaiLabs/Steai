# Screenshot walkthrough — Stellar Testnet

Captioned screenshots of the demo, in the order of the [shot list](demo-script.md). Amounts are Testnet USDC. The Claude Desktop and Provider Portal steps were captured on 7 December 2026 with `reviewer-llm-chat` at 0.022 USDC per successful call; the batch payout is from the 19 November [smoke test](week-4-test-report.md#sow-smoke-scenarios).

| Step | Screenshot | Caption |
| --- | --- | --- |
| 1 | [Gateway home page](https://files.catbox.moe/t1srup.png) | Buyers browse services in the [Service Explorer](https://steai.zenno.moe/services); agents get the same listings from the [public catalog API](https://api-steai.zenno.moe/v1/services) without a provider account. |
| 2 | [Provider checklist](https://files.catbox.moe/nd4nla.png) · [Verified domain and active services](https://files.catbox.moe/z3cd8h.png) · [New service form](https://files.catbox.moe/iwqzcn.png) | Providers sign in with a Stellar wallet and verify their domain and payout wallet before listing a service. |
| 3 | [Listed prices including fees](https://files.catbox.moe/lpociy.png) | The listed total is the provider price plus the platform fee (10% of that price by default). |
| 4 | [Claude Desktop discovers the service](https://files.catbox.moe/4qgf62.png) | The agent finds the LLM service through the STEAI bridge. |
| 5 | [One paid answer](https://files.catbox.moe/iel6is.png) | Claude Desktop paid 0.022 USDC for one answer. |
| 6 | [Receipt screenshot](https://files.catbox.moe/25fj26.png) | The same payment on [Stellar Expert](https://stellar.expert/explorer/testnet/tx/5341cbdd6e89194fb6194f8d24033ce1020140bb73655e927846cc97dc341937). |
| 7 | [Wallet before and after the outage call](https://files.catbox.moe/f4983g.png) | The outage service was no longer listed, so lookup failed before reaching the provider; the balance did not change. |
| 8 | [Call above the price limit](https://files.catbox.moe/rgmcd0.png) | A second call with `maxPrice` 0.001 was blocked before payment. |
| 9 | [Final wallet status](https://files.catbox.moe/tj52ht.png) | 0.022 USDC spent and nothing pending. |
| 10 | [Earnings summary](https://files.catbox.moe/20x9ow.png) · [Payout history](https://files.catbox.moe/hnaoze.png) · [Provider share and platform fee](https://files.catbox.moe/0wnv6t.png) | The provider sees each paid request with its share and the platform fee, separately from payouts. |
| 11 | [Two transfers in the 19 November batch](https://files.catbox.moe/1tbd2e.png) | One [batch payout](https://stellar.expert/explorer/testnet/tx/e01314096a5edae4714bf6d9f9e26200d1e795e844178f2bb922f9415b6c0da4) paid 0.060 USDC to one provider and 0.020 to the other. |
