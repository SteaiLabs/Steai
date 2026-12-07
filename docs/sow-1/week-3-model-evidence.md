# Week 3 model-driven MCP evidence

Date: 2026-11-06 UTC. **Verified after recovery: actual Claude model received the successful paid echo; settlement reconciled without another authorization/debit.** The initial unknown outcome is preserved below chronologically. This is separate from the earlier protocol smoke evidence and is not a Desktop/Cursor interoperability claim.

## Actual Claude Code run

Claude Code `-p` consumed existing user settings (`--setting-sources user`) without reading/printing credentials or changing account/configuration state. Authentication worked: actual model tool-use events prove this sequence:

1. `mcp__steai__search_services` — exact query `week3-browser-echo-1105`; result received.
2. `mcp__steai__get_service` — same slug; result received.
3. `mcp__steai__call_service` — one new call, input `{"message":"hello from Claude Week 3"}`, maxPrice `0.011`; result **pending**, charged **unknown**.
4. `mcp__steai__call_service` — recovery using the **same reservationId**, not a new authorization. The stream contains a rejected tool result; recovery did not complete before the 180-second process deadline. Exit code 143. No successful provider-result return to the model occurred in this initial run; see the successful recovery follow-up below.

The isolated MCP config allowed only search/get/call/wallet-status; built-in tools were disabled (`--tools ''`), permission mode was `dontAsk`, hooks/slash commands/Chrome/session persistence disabled, and model budget capped at $0.50. Recorded model cost: $0.034844. Only the spawned Claude process group was terminated; existing API :3100, provider :4117 and browser were untouched.

## Payment and read-only verification

- Existing Active service: `739b1619-e2f9-43b8-b70f-082ee11f60dd` (`week3-browser-echo-1105`). No service lifecycle changes.
- Durable bridge caps before call: max-per-call **0.011 USDC**, daily **0.011 USDC**, category **test**.
- Exactly one signing-started ledger reservation; summed authorization **110000 atomic = 0.011 USDC**. No second new call or authorization.
- Reservation: `0ea3c15d-c10a-4734-9917-efe9a6824e39`.
- Request: `5a5f88af-c908-408e-952b-f007ca284542`.
- Payer: `GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN`.
- RPC-backed CLI balance before: **77.5425875 USDC**; after: **77.5315875 USDC**. Observed debit **0.0110000 USDC**. XLM unchanged at 9996.6810718.
- Read-only SQL for that request: status **7 / SETTLE_UNKNOWN**, reconciliation_status **0**, total_amount **110000**, provider_status_code **200**, tx_hash **null**. A debit and provider 200 are not proof of conclusively reconciled settlement; no transaction hash is available to report.
- Initial post-timeout CLI status: reserved **0.0110000**, pendingCount **1**, confirmedToday **0**, both payment caps **0**. Unknown authorization is retained, not released.

## Retained recovery state

Private canonical home: `/private/tmp/steai-model-nCy0AX/home` (0700; config, wallet and ledger 0600). Import seed file was deleted immediately after initialization. Private stream/report and read-only DB evidence remain in its parent directory; none are committed. The initial `/tmp` alias was rejected before home creation; initialization succeeded using its canonical `/private/tmp` path.

**Do not delete/reset the ledger or start a replacement paid call.** Any later recovery must use this retained home and original reservation. Both caps are zero; lowering caps did not erase the pending authorization. This follow-up adds only 0.011 USDC of authorization (the previous documented smoke authorized 0.022 USDC), well below the overall 1 USDC ceiling for these documented runs.

No production code, root configuration, global client configuration, accounts, browser state, or parent-owned services were modified. No publication or commit performed.

## Recovery follow-up — 2026-11-06 02:23 UTC

After the parent started the existing background recovery worker with payouts disabled, read-only SQL observed this same request at **SETTLED (3), MATCHED (1)**. No manual SQL state changes occurred. Its stored transfer proof identifies Testnet USDC contract `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`, the original payer, recipient `GAM6UMIDEHSUTJCBWOK5M6YDDTFTPA5IALVIOQDPON7CNPEHDLFXPBFQ`, and **110000 atomic USDC** at ledger **5581560**. Independent public Testnet RPC `getTransaction` returned **SUCCESS** for the matching hash and ledger (createdAt `1793931441`).

A second actual Claude Code model run used the **same home**, unchanged zero caps, user authentication, isolated MCP config, no built-in tools/hooks/Chrome, only call-service and wallet-status permissions, a 180-second deadline and $0.25 budget. It exited **0** without timeout, recorded cost **$0.022189**, and invoked exactly one tool:

```json
{"tool":"mcp__steai__call_service","input":{"reservationId":"0ea3c15d-c10a-4734-9917-efe9a6824e39"}}
```

The actual tool result received by the model had **status success**, **charged true**, amount **0.0110000**, the same request/reservation IDs, and provider data containing the original **`hello from Claude Week 3`** message. No tool error occurred.

Transaction: [90fa9b823528aafef17d1579a857077a97cab6da4b7adffc1018f68a1c030df8](https://stellar.expert/explorer/testnet/tx/90fa9b823528aafef17d1579a857077a97cab6da4b7adffc1018f68a1c030df8).

Final safety verification:

- Ledger still contains **exactly one** reservation, now **charged**, with original signing-start time `2026-11-06T02:16:35.630Z`; summed signing-started amount remains **110000 atomic**.
- Balance remains **77.5315875 USDC**, identical to the initial post-call balance. Original pre-call **77.5425875** minus final balance is **0.0110000 USDC**; recovery added **zero debit**.
- Confirmed today **0.0110000**, reserved **0**, pendingCount **0**; max-per-call and daily caps remain **0**.
- Home/ledger retained unchanged in location. Private recovery stream/report are retained outside Git. No new initialization, funding, signing authorization or service call by slug occurred.
- Parent-owned worker/API/provider/browser were not stopped or modified. This completes model-driven search → details → paid request → recovered successful result verification, not Desktop/Cursor UI verification.
