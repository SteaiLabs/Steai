# Provider earnings response contract (v1)

Read-only JWT endpoints:

- `GET /v1/provider/earnings/summary`
- `GET /v1/provider/earnings/payouts`
- `GET /v1/provider/earnings/requests`

All return HTTP 200 and `Cache-Control: no-store`. Authentication is the existing global JWT guard (`Authorization: Bearer <access token>`); missing/invalid credentials return 401. Invalid list pagination returns the existing 422 validation error envelope. No provider ID is accepted: the JWT `CurrentUser.id` scopes **persisted `providerUserId` snapshots**, never the current service owner. Rows with a null provider snapshot are not assigned to anybody by this API. Ownership query overrides are stripped by the existing whitelist validation pipe.

There is **no extra success envelope**. Summary is a JSON object; lists use the existing `{ "data": [...], "pagination": {...} }` format. Dates serialize as ISO-8601 strings. Nullable fields listed below are present with `null`, not omitted. All amounts are **USDC decimal strings with exactly seven fractional digits**, not atomic units or JSON numbers. Keep them as strings or use decimal/BigInt arithmetic; even individual atomic amounts may exceed `2^53`.

This module imports no payout executor, recovery/reconciliation service, RPC client, job queue, or scheduler. It only reads database state and the already-loaded `payout` configuration.

## Summary

Exact response fields, with illustrative values:

```json
{
  "pending": { "amount": "1.0000000", "requestCount": 2 },
  "inPayout": { "amount": "0.5000000", "requestCount": 1 },
  "paid": { "amount": "10.0000000", "requestCount": 20 },
  "unresolved": { "amount": "0.2500000", "requestCount": 1 },
  "unverified": { "amount": "0.7500000", "requestCount": 3 },
  "notPayable": { "amount": "0.1000000", "requestCount": 1 },
  "payoutsEnabled": false,
  "payoutIntervalMs": 300000,
  "nextScheduledAt": null
}
```

Every bucket has exactly `amount: string` and `requestCount: number` (nonnegative integer). These are sums of request **providerAmount snapshots**, excluding fees, and counts of requests, **not payout-item/batch counts**. All buckets are disjoint. Empty buckets contain `"0.0000000"` and `0`.

| Bucket / request `earningsStatus` | Meaning |
| --- | --- |
| `unverified` / **0** | Settled but not reconciled as MATCHED, unknown numeric states, or inconsistent/missing payout linkage. Not included in pending, inPayout, or paid. |
| `pending` / **1** | Request SETTLED + reconciliation MATCHED, with no payout reservation. Accounting eligibility only; wallet readiness, minimums, receipt checks, treasury balance, and executor policy can still delay/block payout. |
| `inPayout` / **2** | Request SETTLED + MATCHED, linked to this provider's PENDING payout item and a PENDING/SUBMITTED batch with a recognized reconciliation state. **Reserved, not paid**, including ambiguous submission or negative reconciliation while the reservation remains held. |
| `paid` / **3** | Request SETTLED + MATCHED, linked to this provider's CONFIRMED payout item, whose batch is CONFIRMED **and** reconciliation MATCHED. A transaction hash, submitted batch, or payout reservation alone is insufficient. |
| `unresolved` / **4** | Request SETTLING, SETTLE_UNKNOWN, or SETTLE_FAILED. The API does not load private proofs, so even SETTLE_FAILED is conservatively unresolved; legacy rows are **not asserted to be uncharged/unpaid**. |
| `notPayable` / **5** | Known pre-settlement/provider-failure/expiry request state with no reservation and a recognized reconciliation state. Not an earned balance; CREATED/VERIFIED/FORWARDED may progress later. This is not a universal on-chain absence assertion. |

Unverified/unresolved/notPayable amounts are nominal snapshot totals, **not earned income or payable debt**. The API trusts stored reconciliation decisions and does not revalidate on-chain proofs. A failed payout whose reservation was correctly released moves the still-matched settled requests back to pending; the failed payout attempt remains in payout history. Unknown future status numbers never default to paid/payable.

`payoutsEnabled: boolean` and `payoutIntervalMs: number` mirror configuration, not worker health. `nextScheduledAt: string | null` is currently **always null**, even when enabled: an interval is not a known execution time. Do not infer the next run as now + interval, last payout + interval, or treat enabled as a scheduling guarantee.

## List pagination

Both lists accept only the inherited pagination inputs:

| Query | Default | Validation |
| --- | --- | --- |
| `page` | `1` | Integer 1..90071992547409 (keeps offsets safely representable) |
| `limit` | `10` | Integer 1..100 |
| `order` | `DESC` | Exactly `ASC` or `DESC` |

Ordering is `(createdAt, id)` in the requested direction, with a unique-ID tie breaker. No status/service/provider filter is currently supported. Each list returns only the caller's rows; totalRecords counts only those rows. A page beyond the end returns an empty data array with the actual totalRecords. Offset pages are not a frozen snapshot under concurrent writes.

Exact pagination JSON fields:

```json
{
  "limit": 10,
  "currentPage": 1,
  "totalRecords": 1,
  "totalPages": 1
}
```

The shared `OffsetPaginationDto` also declares optional `nextPage`/`previousPage`, but currently calculates them before `totalPages` is initialized, so they are omitted from serialized JSON. This API deliberately does not change that shared contract. Clients should use `currentPage` and `totalPages` for navigation.

## Requests

Exact list shape (example item):

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000001",
      "requestId": "gateway-request-id",
      "serviceId": "00000000-0000-4000-8000-000000000002",
      "serviceName": "Example API",
      "providerAmount": "0.1000000",
      "feeAmount": "0.0100000",
      "totalAmount": "0.1100000",
      "status": 3,
      "reconciliationStatus": 1,
      "earningsStatus": 1,
      "payoutId": null,
      "txHash": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "createdAt": "2026-11-03T09:00:00.000Z",
      "settledAt": "2026-11-03T09:00:01.000Z"
    }
  ],
  "pagination": { "limit": 10, "currentPage": 1, "totalRecords": 1, "totalPages": 1 }
}
```

- `id`, `serviceId`: UUID strings; `requestId`: gateway correlation string.
- `serviceName: string | null`: latest stored display name, **not a historical name snapshot**. The LEFT JOIN includes soft-deleted and owner-transferred services; unavailable service rows produce null without hiding the request. Service owner, endpoint, wallet, and other service fields are not exposed.
- `providerAmount`, `feeAmount`, `totalAmount`: exact original request amount snapshots. Listing an amount is not a claim of successful settlement.
- `status`, `reconciliationStatus`, `earningsStatus`: numeric enums (tables below). Preserve unknown raw status numbers for display as unknown; use earningsStatus for the conservative accounting classification.
- `payoutId: UUID string | null`: this provider's linked payout item, not the batch. Also null for an inconsistent cross-provider/missing association; classification remains unverified rather than pending in that case.
- `txHash: string | null`: collection/settlement transaction hash or lookup hint, **not** the outgoing provider payout transaction and not proof by itself.
- `createdAt: ISO string`; `settledAt: ISO string | null`.

## Payouts

A row is one **provider payout item**, not a whole batch. A shared batch may contain other providers, but those items, wallets, amounts, batch totalAmount and opCount are never selected or returned.

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000003",
      "batchId": "00000000-0000-4000-8000-000000000004",
      "payoutWallet": "G_PROVIDER_SNAPSHOT_ADDRESS",
      "amount": "0.5000000",
      "requestCount": 5,
      "status": 0,
      "createdAt": "2026-11-03T09:00:00.000Z",
      "batch": {
        "status": 1,
        "trigger": 0,
        "network": "stellar:testnet",
        "txHash": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        "reconciliationStatus": 0,
        "submittedAt": "2026-11-03T09:00:01.000Z",
        "confirmedAt": null
      }
    }
  ],
  "pagination": { "limit": 10, "currentPage": 1, "totalRecords": 1, "totalPages": 1 }
}
```

Exact fields are as shown: `id`, `batchId`, `payoutWallet`, `amount` are strings; `requestCount` and `status` are integers; `createdAt` is an ISO string. `batch` is the shown allowlisted object or null if unavailable. Nested `status`, `trigger`, `reconciliationStatus` are numeric enums; `network` is a string; `txHash`, `submittedAt`, `confirmedAt` are nullable strings (timestamps ISO). There is no nested items array.

`amount` is the planned amount of this attempt; **do not sum all payout history as paid earnings** (pending/failed attempts and retries would overcount). Use summary.paid. For displaying a paid payout item require item CONFIRMED + batch CONFIRMED + batch reconciliation MATCHED. Confirmation timestamps and transaction hashes alone do not establish that condition.

## Numeric status tables

- **ServiceRequestStatus**: CREATED=0, VERIFIED=1, FORWARDED=2, SETTLED=3, PROVIDER_FAILED=4, SETTLE_FAILED=5, SETTLING=6, SETTLE_UNKNOWN=7, PROVIDER_TIMEOUT=8, EXPIRED=9. SETTLED means collection, not provider payout.
- **ReconciliationStatus** (request or batch): PENDING=0, MATCHED=1, MISMATCH=2, NOT_FOUND=3. NOT_FOUND alone is not a complete absence proof.
- **PayoutStatus** (item): PENDING=0, CONFIRMED=1, FAILED=2.
- **PayoutBatchStatus**: PENDING=0, SUBMITTED=1, CONFIRMED=2, FAILED=3.
- **PayoutTrigger**: SCHEDULE=0, THRESHOLD=1, MANUAL=2.
- **EarningsStatus** (derived, not persisted): UNVERIFIED=0, PENDING=1, IN_PAYOUT=2, PAID=3, UNRESOLVED=4, NOT_PAYABLE=5.

Never use enum truthiness: zero is a real status. Unknown numbers remain numbers in raw status fields and must render as unknown, not success.

## Privacy boundary

Queries have explicit SELECT allowlists and responses have independent, recursively excluded DTO allowlists. No entity is serialized directly. Never select or return `responseBody`, `paymentResponse`, `signedAuthDigest`, `resultTokenHash`, `reconciliationProof`, or `envelopeXdr`. No payment/result capabilities, failure text, treasury keys, current service-owner data, or another provider's payout items are included.
