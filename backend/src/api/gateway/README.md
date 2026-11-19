# Gateway payment and replay contract

## Bazaar discovery

`GET /discovery/resources` is public and version-neutral (no `/v1` prefix).
It returns the x402 v2 `items`/`pagination` envelope, with `limit` (1–100,
20 by default), `offset` (0 by default), and optional `type=http`. Other
transport types return an empty page. Only Active, non-deleted services are
listed; an unavailable facilitator returns 503 rather than invented payment
requirements. `accepts` uses the same total price, fee rounding and fee-sponsored
Stellar Testnet requirements as the paid endpoint.

Gateway 402 JSON and its encoded `PAYMENT-REQUIRED` header both include
`extensions.bazaar` describing a JSON POST and the provider's stored examples.
Examples are descriptive, not enforced JSON Schema. Examples larger than 2 KiB
are replaced with `{}` in discovery metadata to bound HTTP-header size; complete
formats remain available in `/v1/services/:slug`. Optional `resource.serviceName`
and `tags` are included only when they satisfy Bazaar's printable-ASCII/32-character
limits. No provider URL, payout wallet, request input or result capability is added.

Clients echo the declaration in `PaymentPayload.extensions` for compatible
facilitators to index it. Publishing metadata does **not** guarantee indexing by
OZ Channels or any third-party Bazaar. This is not a second payment/settlement
path: admission, forwarding, settlement and replay behavior remain unchanged.

## Result capability

Signed Stellar authorization becomes **public in the settled transaction**. Its digest and nonce identify a payment; neither authorizes a cached provider result.

- Before the first call, generate a cryptographically random 32-byte token (`randomBytes(32).toString('base64url')`) and send it as `X-Steai-Result-Token`. It must be canonical unpadded base64url (43 characters). This lets a client retry safely after losing the first response.
- If omitted on a newly admitted call, the gateway generates a token and returns it in the **response header only**, including on a pending settlement. Only its SHA256 is stored in `service_request.result_token_hash` (`select:false`). A generated token lost with the response cannot be recovered from its hash.
- Keep tokens private and out of URLs, logs, analytics, and DTOs. Never derive one from a payment signature, nonce, request ID, or idempotency key.
- Resending the original `PAYMENT-SIGNATURE` never forwards or settles twice. Without the matching result token, replay returns **409 `replay_authorization_required`**, with public status metadata only.
- With the token, a settled request replays its cached JSON and `PAYMENT-RESPONSE`, with `X-Steai-Idempotent-Replay: true`. In-flight requests return 409. Failed calls return their generic 424 outcome (body `status` is `provider_failed` or `provider_timeout`); no provider failure body is cached or disclosed. 424 is used instead of 502/504 because CDN proxies such as Cloudflare replace origin 502/504 responses and drop `X-Steai-Request-Id`.
- For an existing `Idempotency-Key`, the matching result token is also required. Even a valid, unexpired authorization with an unconsumed nonce may have been published in a failed on-chain transaction; it is never an alternative result-access credential. A duplicate's new payment is **not settled**. Generate and retain the result token before the first call to survive a lost response.
- Keys are scoped to network+payer+service. Canonical JSON body and service identity must match; even a failed key cannot be reused for a different body. Retrying a conclusively failed call requires a **new payment identity**.
- Replay checks precede current service price/status checks and payer concurrency gating. Purchased results remain accessible after pause/deletion/price edits.

`GET /v1/gateway/requests/:requestId` exposes only request ID, status, charged (`true`, `false`, or `unknown`), transaction hash, and explorer URL. It adds `result` only for a chain-confirmed settlement with the matching result-token header. A payment-signature header alone has no effect. Unknown IDs return 404; invalid/missing capabilities reveal no provider body or wallets. Responses are `Cache-Control: no-store`.

## Settlement semantics

Provider transport errors, timeouts, non-2xx responses, invalid JSON, and oversized responses do not trigger settlement. JSON is bounded and persisted before the conditional transition to `SETTLING`.

All ambiguous facilitator negatives and exceptions (including `success:false` and structural `SettleError`) default to `SETTLE_UNKNOWN`, not not-charged. A valid hash is only a lookup hint. `UsdcLedgerService.getTransferProof(hash, auth)` must confirm the full configured SAC transfer and exact signed-auth identity. Positive chain proof is authoritative even if the facilitator reported failure. RPC unavailability and post-submission DB errors return 202/unknown and withhold the body.

Only compare-and-set updates are used. Late results never overwrite terminal recovery decisions. Unknown settlements continue to consume payer concurrency capacity, including after auth expiry. Legacy `SETTLE_FAILED` rows without complete absence proof remain unknown.

## Step 5 recovery interface

- `GatewayRequestStore.findByRequestId` deliberately loads hidden response, token-hash, auth-digest, and proof fields. Never serialize an entity to an API response.
- `GatewayRequestStore.transition(requestId, allowedStatuses, patch)` returns whether exactly one row changed. Use it instead of saving stale entities.
- `paymentAuthFromRequest(row, configuredSacId)` reconstructs persisted identity, or returns null for incomplete legacy rows.
- Successful recovery may transition `SETTLING`/`SETTLE_UNKNOWN` to `SETTLED`, setting `txHash`, `settledAt`, `reconciliationStatus=MATCHED`, `reconciledAt`, `reconciliationProof: TransferProof`, and an encoded successful `paymentResponse`. Preserve the cached response and result-token hash.
- For `findTransfer(...).outcome === 'absent'`, persist a `TransferAbsenceProof` (`version:1`, `kind:'transfer_absence'`, `auth`, complete `coverage`, `observedAt`) atomically with `SETTLE_FAILED`. The gateway requires this durable, identity-bound coverage before reporting that settlement as not charged or allowing an idempotent retry.
- `EXPIRED` is reserved for CAS transitions from pre-submission `VERIFIED`/`FORWARDED`, never a shortcut for uncertain settlement.
- Legacy rows have no result token; the capability migration intentionally leaves those hashes null rather than inventing ownership.

CORS and HTTP logging must allow/expose the relevant headers and redact payment signatures/result capabilities (owned by the parent integration task). The runtime TypeORM logger separately redacts all payment-ledger SQL/parameters and error row details, because HTTP-header redaction cannot protect cached bodies, encoded response headers, or signed evidence in database writes.
