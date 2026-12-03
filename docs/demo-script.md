# Demo screenshot shot list

Use this list to repeat the [captioned walkthrough](screenshot-walkthrough.md) on **Stellar Testnet**. Check current service names and prices before starting. Before uploading PNGs to Catbox, check that they contain no wallet secrets, result tokens, bridge home paths or unrelated conversations. Link the verified uploads in the evidence instead of keeping image files in the repository.

| Step | Screen | What the caption should explain |
| --- | --- | --- |
| 1 | Home page | Where a buyer browses and a provider lists a service. |
| 2 | Portal → Services, verified domain and New service form | Which endpoint is active. A blank form is not a newly published service. |
| 3 | Explorer → selected LLM | Provider price, platform fee and total per successful call. |
| 4 | Claude Desktop or Cursor searching via STEAI | The four bridge tools and current listings; discovery is free. |
| 5 | One successful LLM call | Answer, amount charged and public transaction link. |
| 6 | Stellar Expert receipt from step 5 | That same transaction succeeded on Testnet. |
| 7 | Failed call with wallet status before and after | Whether the provider was reached, anything was charged or anything remains pending. |
| 8 | Call with a price limit below the listed total | The bridge refused the call before payment. |
| 9 | Wallet status | Confirmed spend, reserved amount and remaining daily budget. |
| 10 | Portal → Earnings, request and payout history | Match the collection link to step 5. Distinguish the provider's share from the fee and from a completed payout. |
| 11 | Stellar Expert batch payout | One transaction paid two recipients. Date the transfer if it is from another run. |

## Claude Desktop / Cursor checklist

1. **Prepare.** Follow the [agent onboarding guide](onboarding-agent.md) to install the bridge for your client. Use its existing private wallet and ledger. Check the public gateway, Stellar Testnet, at least 0.2 test USDC, and limits of at most 0.05 per call / 0.50 per UTC day. Do not increase stricter limits for a screenshot.
2. **Discover.** Ask the client to list its STEAI tools and search without paying. Cross-check the selected slug and total against the Explorer. The captured run used `reviewer-llm-chat` at 0.022 USDC.
3. **Pay once.** Ask for a one-sentence answer using that service, with `maxPrice` set to the verified total. Open the returned public transaction link. If the result is pending, recover the **original reservation**, not a fresh paid request.
4. **Check failure.** Read `wallet_status`, try the test outage service once, and read the wallet again. If the slug is unavailable, label the lookup failure accurately; the [Week 4 provider failure](week-4-test-report.md#sow-smoke-scenarios) is separate evidence.
5. **Check limits.** Request the LLM again with a lower per-request `maxPrice` (0.001 in the walkthrough). Capture the refusal without changing wallet policy. Read `wallet_status` once more.
6. **Verify as the provider.** In Earnings, find the request matching the Desktop receipt. Check payout status separately: a settled collection does not mean the provider has already been paid. Link the public receipts beside the screenshots and update the [evidence index](evidence.md).
