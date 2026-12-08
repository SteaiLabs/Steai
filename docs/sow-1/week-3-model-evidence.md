# Week 3 model-driven MCP evidence

Date: 2026-12-08 UTC. **Verified: an actual Claude model discovered the service, paid once and received the successful echo; the settlement reconciled as SETTLED / MATCHED.** This is separate from the protocol smoke evidence in [week-3-live-evidence.md](week-3-live-evidence.md) and is not a Claude Desktop or Cursor UI validation.

## Actual Claude Code run

Claude Code **2.1.339** (`-p`, model `claude-sonnet-5-5`) used the existing user settings (`--setting-sources user`) without reading or printing credentials or changing account/configuration state. A first attempt at 04:11:41 UTC exited **1** with **not logged in** and invoked no tools. After the user confirmed the CLI login, the second attempt ran 04:13:41–04:14:15 UTC and exited **0**. Its model tool-use events show this sequence:

1. `mcp__steai__search_services` — exact query `week3-browser-echo-1208`; result received (`withinLimits: true`).
2. `mcp__steai__get_service` — same slug; result received. It reported `withinLimits: false` with `limitReason: budget_unavailable`, although the search result and the following call accepted the price.
3. `mcp__steai__call_service` — one new call, input `{"message":"hello from Claude Week 3"}`, maxPrice `0.011`; result **success**, **charged true**, amount **0.0110000**, provider data containing the original **`hello from Claude Week 3`** message.

The result was not pending, so no recovery call was needed or made. No tool error occurred.

The isolated MCP config allowed only search/get/call/wallet-status; built-in tools were disabled (`--tools ''`), permission mode was `dontAsk`, hooks/slash commands/Chrome/session persistence were disabled, and the model budget was capped at $0.50. Recorded model cost: $0.0220901, 4 turns.

## Payment and read-only verification

- Service: `d1ebeb57-6545-4a10-84bf-0fce439295ee` (`week3-browser-echo-1208`), created and published through the Portal in the [browser check](week-3-browser-evidence.md).
- Bridge caps before the call: max-per-call **0.011 USDC**, daily **0.011 USDC**, category **test**.
- Exactly one signing-started ledger reservation; summed authorization **110000 atomic = 0.011 USDC**. No second call or authorization.
- Reservation: `02e62f5d-77dc-4c83-bea3-d3e4c4f59659`.
- Request: `1e60beb8-cec5-4423-b45e-380d049d9915`.
- Payer: `GAC3BDFICYGIUMIVPP2PDTPYSFIO7NGXCV5MRH7SGD3G7HBKMP4PHB2M`.
- CLI balance before: **21.8979000 USDC**; after: **21.8869000 USDC**. Observed debit **0.0110000 USDC**.
- Read-only SQL for that request: status **3 / SETTLED**, reconciliation_status **1 / MATCHED**, total_amount **110000**, provider_status_code **200**.
- Post-run CLI status: confirmed today **0.0110000**, reserved **0**, pendingCount **0**, remaining daily budget **0**.

Transaction: [5a3d857b888c718e9aa6f823e34237e5396c7fe53021eddb626cb99e4459d10f](https://stellar.expert/explorer/testnet/tx/5a3d857b888c718e9aa6f823e34237e5396c7fe53021eddb626cb99e4459d10f), successful in ledger 6135919: `GAC3…HB2M` sent 0.0110000 USDC to the treasury `GAM6…PBFQ`.

## Private state

The bridge home was a new private directory (0700; config, wallet and ledger 0600), later moved with its ledger intact to private storage outside the repository. The payer seed was imported from a 0600 file that was deleted immediately after initialization. The stream, stderr log and home remain outside Git; none are committed.

**Do not delete/reset the ledger or start a replacement paid call** to resolve an uncertain outcome; recover with the original reservation.

No production code, root configuration, global client configuration, accounts or parent-owned services were modified. No publication or commit was performed. This completes model-driven search → details → paid request → successful result verification, not Desktop/Cursor UI verification.
