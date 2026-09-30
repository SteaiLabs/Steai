# Stellar AI Service Gateway — Technical Design

> Cập nhật: 09/2026. Phiên bản thư viện ở mục 2 đúng tại thời điểm viết; cần kiểm tra lại bằng `npm view <pkg> version` trước khi triển khai.

---

### 1. Kiến trúc tổng thể

Hệ thống có 3 tác nhân chính:

- **Buyer (AI Agent)**: Dùng 1 ví Stellar có USDC (tài khoản `G...` hoặc smart account `C...`), tìm dịch vụ, gọi dịch vụ và trả tiền tự động qua x402. Không cần XLM vì facilitator trả phí mạng.
- **Gateway (nền tảng)**: Quản lý catalog, proxy request, xác minh và settle thanh toán, thu phí sàn (take-rate), rồi chi trả (payout) cho Provider.
- **Seller / Provider (bên thứ 3)**: Đăng ký endpoint API, khai báo schema, định giá USDC/request và địa chỉ ví Stellar `G...` để nhận tiền.

```
 ┌──────────── Agent host (Claude, Cursor, LangGraph, OpenAI Agents SDK...) ────────────┐
 │  Agent ──MCP (stdio)──► Local Wallet Bridge (giữ key ký, áp budget/max price)        │
 └───────────────────────────────────┬──────────────────────────────────────────────────┘
                                     │ 1. Discovery: MCP (Streamable HTTP) / REST / Bazaar
                                     │ 2. Invoke + x402 payment payload (auth entry đã ký)
                                     ▼
 ┌──────────────────────────── Gateway ───────────────────────────┐
 │ Catalog & Search ─ Payment Guard (verify → claim) ─ Proxy       │
 │ Ledger (double-entry) ─ Payout worker ─ Reconciler (Stellar RPC)│
 └──────┬─────────────────────────┬──────────────────────┬─────────┘
        │ 3. Forward request       │ 5. /verify, /settle   │ 6. Payout theo lô
        │    (ký RFC 9421)         ▼                       ▼
        ▼                   x402 Facilitator ──► Stellar ──► Ví Provider (G...)
  3rd-Party Provider        (OZ Channels)       (USDC SAC)
        │ 4. Response (validate schema)          │
        └────────────────────────────────────────┘ USDC vào ví Treasury Gateway
```

Nguyên tắc thiết kế:

- **Agent chỉ trả tiền khi dịch vụ thành công**: dùng luồng chuẩn x402 v2 `verify → thực thi → settle → respond`.
- **Gateway là merchant of record**: toàn bộ thanh toán x402 vào ví Treasury của Gateway, phần của Provider được ghi sổ và chi trả theo lô (xem 3.B).
- **Discovery theo chuẩn mở**: MCP, OpenAPI 3.1 + `x-payment-info`, x402 Bazaar. Không tự tạo định dạng riêng.

---

### 2. Tech stack

| Tầng | Lựa chọn | Ghi chú |
| --- | --- | --- |
| Runtime / ngôn ngữ | TypeScript, Node.js 24 LTS | SDK x402, MPP và MCP đều ưu tiên TypeScript |
| HTTP framework | Hono | Chạy được trên Node, Bun, Cloudflare Workers; có `@x402/hono` |
| Thanh toán | `@x402/core`, `@x402/hono`, `@x402/stellar`, `@x402/fetch` (v2.27.x, cùng major) | Scheme `exact`, network `stellar:testnet` / `stellar:pubnet` (CAIP-2) |
| Facilitator | OpenZeppelin Channels (Built on Stellar) | Có testnet và mainnet, cần API key, tài trợ phí. `x402.org/facilitator` chỉ hỗ trợ testnet |
| MCP | MCP spec `2026-07-28`, TypeScript SDK v2 (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`), `@x402/mcp` | SDK v1 (`@modelcontextprotocol/sdk`) chỉ hỗ trợ tới spec `2025-11-25` |
| Stellar | `@stellar/stellar-sdk`, Stellar RPC | Dùng RPC `getEvents` để đối soát, Horizon chỉ cho classic payout nếu cần |
| Database | PostgreSQL 17 + `pgvector`, Drizzle ORM | Catalog, ledger, idempotency; hybrid search (full-text + vector) |
| Queue / job | `pg-boss` (chạy trên Postgres) | Payout, đối soát, health-check provider. Không cần Redis ở MVP |
| Validation | Zod 4 + JSON Schema 2020-12 | Chuẩn schema mặc định của MCP hiện tại |

MPP (`@stellar/mpp` 0.7.x + `mppx` 0.6.x) để giai đoạn sau. Hai gói này đang pin peer dependency chặt, dễ lỗi `ERESOLVE` nếu cài chung với bản mới nhất.

---

### 3. Các thành phần kỹ thuật

#### A. Provider Onboarding

REST API `POST /v1/providers/services` và một web form tối giản. Mỗi service gồm:

1. **Metadata**: tên, mô tả (viết cho LLM đọc), danh mục (LLM, Search, Image, Data, Code Execution...), tags, ví dụ gọi.
2. **Endpoint**: URL HTTPS của Provider, method, timeout tối đa.
3. **Input/Output Schema**: JSON Schema 2020-12. Input schema dùng để sinh MCP tool definition; output schema dùng để kiểm tra response (mục C).
4. **Giá & ví nhận tiền**:
   - Giá cố định theo request, ví dụ `0.005 USDC`. USDC trên Stellar có 7 chữ số thập phân (`0.005` = `50000` base units), khác EVM (6).
   - Ví `G...`: Gateway kiểm tra địa chỉ hợp lệ (`StrKey.isValidEd25519PublicKey`) và **đã có trustline USDC**, nếu không payout sẽ lỗi `op_no_trust`.
5. **Xác minh quyền sở hữu endpoint**: Provider đặt token vào `/.well-known/stellar-gateway-verification` hoặc DNS TXT trước khi service được public.
6. **Xác thực Gateway → Provider**: dùng **HTTP Message Signatures (RFC 9421) với Ed25519** thay vì shared secret tĩnh.
   - Gateway công bố public key (JWKS) tại `/.well-known/http-message-signatures-directory`, xoay khoá định kỳ.
   - Chữ ký phủ `@method`, `@authority`, `@path`, `content-digest`, `created`, `expires`, `nonce`, cùng header `X-Gateway-Request-Id` và `X-Gateway-Payer`.
   - Cung cấp middleware verify cho Provider (npm package + ví dụ Python). Provider nào chưa tích hợp được thì fallback HMAC-SHA256 với secret do Gateway sinh (xoay được).

#### B. Thanh toán & chia doanh thu

**Mô hình phí**: Provider đặt giá gốc, Gateway cộng phí sàn (take-rate cấu hình được, mặc định 10%). Agent thấy một giá tổng duy nhất trong 402 Challenge.

- Ví dụ: giá Provider `0.010 USDC`, phí sàn `0.001 USDC`, Agent trả `0.011 USDC`.

**Thiết kế MVP: Merchant of record + ledger + payout theo lô**

1. `payTo` = ví Treasury của Gateway, `amount` = giá tổng.
2. Settle thành công thì ghi **ledger kép (double-entry)** trong Postgres: `agent_payment` → `provider_payable` (giá gốc) + `gateway_revenue` (phí). Lưu kèm `tx_hash`, `payer`, `service_id`, `request_id`.
3. **Payout worker** chạy định kỳ (ví dụ mỗi giờ, hoặc khi số dư phải trả vượt ngưỡng): gom nhiều lệnh `Payment` USDC classic vào một transaction, tối đa 100 operation mỗi transaction. Cả lô thành công hoặc thất bại cùng nhau.
4. **Reconciler** đọc sự kiện `transfer` của USDC SAC qua Stellar RPC `getEvents` để đối chiếu ledger với on-chain (Treasury nhận vào, payout chi ra).
5. Provider xem được số dư chờ trả, lịch sử payout và tx hash trên Stellar Explorer, nên dòng tiền vẫn minh bạch dù không tách on-chain ngay.

Ưu điểm: dùng được stock SDK và facilitator ngay, phí mạng thấp (1 tx cho 100 payout), dễ làm hoàn tiền và điều chỉnh. Đổi lại, Gateway giữ tiền tạm thời (custodial ngắn hạn). Cần điều khoản rõ ràng với Provider và xem xét pháp lý trước khi lên mainnet.

#### C. Luồng request & xử lý khi Provider lỗi

Luồng chuẩn x402 v2 là `verify → thực thi → settle → respond`. Agent ký **auth entry**, không ký cả transaction, nên tiền chưa bị trừ cho tới khi Gateway gọi `/settle`. Auth entry có thời hạn theo ledger (`maxTimeoutSeconds`, mỗi ledger khoảng 5s). Nếu Gateway không settle, auth entry tự hết hạn và không thể dùng lại, không cần "huỷ" gì cả.

```
1. Nhận request + payment payload
2. /verify với facilitator (chỉ đọc, KHÔNG giữ tiền)
3. Claim idempotency: INSERT payment_key (network + payer + nonce) ... ON CONFLICT DO NOTHING
   → request trùng: chờ và trả lại kết quả đã lưu, không gọi Provider lần 2
4. Forward sang Provider (ký RFC 9421), timeout < maxTimeoutSeconds - biên an toàn
5. Validate response: HTTP 2xx + khớp output schema + giới hạn kích thước
6. Hợp lệ → /settle → ghi ledger → trả kết quả + header PAYMENT-RESPONSE (tx hash)
   Không hợp lệ → không settle → trả lỗi cho Agent (Agent không mất tiền)
```

| Tình huống | Xử lý |
| --- | --- |
| Provider timeout / 5xx / 4xx | Không settle. `@x402/*` middleware mặc định bỏ qua settle khi status ≥ 400. Ghi nhận vào điểm tin cậy của Provider |
| Provider trả 200 nhưng sai schema / rỗng | Gateway chuyển thành lỗi 502 và không settle |
| Settle thất bại (hết số dư, auth hết hạn) | Không trả kết quả cho Agent, trả lại 402. Không ghi `provider_payable` |
| Settle timeout (không rõ kết quả) | Đánh dấu `SETTLE_UNKNOWN`, reconciler tra on-chain, không gọi lại Provider |
| Agent gửi nhiều request song song cùng một số dư | `/verify` không giữ tiền, nên áp giới hạn concurrency / số tiền đang chờ theo từng payer |

State machine của một request: `RECEIVED → VERIFIED → CLAIMED → UPSTREAM_OK | UPSTREAM_FAILED → SETTLED | SETTLE_FAILED | SETTLE_UNKNOWN`.

**Response streaming (LLM SSE)**: middleware x402 buffer toàn bộ response tới khi settle xong, nên không stream được. MVP trả non-streaming. Cách làm sau: settle ngay khi Provider trả byte đầu tiên hợp lệ, chấp nhận rủi ro stream bị đứt giữa chừng.

**Tác vụ dài (tạo ảnh/video, crawl)**: vượt thời hạn auth entry. Dùng job bất đồng bộ (MCP Tasks extension `io.modelcontextprotocol/tasks`), settle khi tạo job (upfront) và có chính sách hoàn tiền.

**Chất lượng**: HTTP 200 không có nghĩa là kết quả tốt. Theo dõi tỉ lệ lỗi, latency p95 và khiếu nại của Agent (`POST /v1/requests/:id/dispute`) để tính reputation score hiển thị trong catalog. Hoàn tiền thủ công từ Treasury trong MVP.

Phác thảo route proxy với Hono. API cần kiểm tra lại theo phiên bản `@x402/*` khi triển khai:

```ts
import { Hono } from "hono";
import { paymentMiddleware } from "@x402/hono";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { ExactStellarScheme } from "@x402/stellar/exact/server";

const NETWORK = process.env.STELLAR_NETWORK ?? "stellar:testnet";
const TREASURY = process.env.GATEWAY_TREASURY_ADDRESS!; // G... đã có trustline USDC

const facilitator = new HTTPFacilitatorClient({
  url: process.env.FACILITATOR_URL!, // đặt tường minh, tránh fallback sang facilitator mặc định
  createAuthHeaders: async () => {
    const h = { Authorization: `Bearer ${process.env.OZ_API_KEY}` };
    return { verify: h, settle: h, supported: h };
  },
});
const resourceServer = new x402ResourceServer(facilitator)
  .register(NETWORK, new ExactStellarScheme());

const app = new Hono();

app.use(
  paymentMiddleware(
    {
      "POST /v1/services/:serviceId/invoke": {
        accepts: {
          scheme: "exact",
          network: NETWORK,
          payTo: TREASURY,
          // Giá lấy từ DB theo serviceId (giá gốc + take-rate), phải ổn định
          // giữa lần 402 và lần retry có payment, nên không dựa vào input của client.
          price: async (ctx) => getListedPrice(ctx.adapter.getPath()),
          maxTimeoutSeconds: 60,
        },
        description: "Invoke a marketplace service",
      },
    },
    resourceServer,
  ),
);

app.post("/v1/services/:serviceId/invoke", async (c) => {
  // claim idempotency → forward (RFC 9421) → validate schema
  // Trả status >= 400 khi upstream lỗi để middleware bỏ qua settle.
  return proxyToProvider(c);
});
```

#### D. Tầng khám phá cho Agent (Discovery)

**1. Remote MCP Server (kênh chính)**

- Theo spec MCP `2026-07-28`: stateless, Streamable HTTP một endpoint POST, không sticky session, nên scale ngang sau load balancer thông thường. Dùng cache hint (`ttlMs`) và danh sách tool có thứ tự cố định để tận dụng prompt cache.
- Không đẩy hàng trăm tool ra cùng lúc (tốn context, agent chọn sai tool). Chỉ expose vài **meta-tool**:
  - `search_services(query, category?, max_price?)`: hybrid search (full-text + `pgvector`), trả tên, mô tả, giá, reputation.
  - `describe_service(service_id)`: input/output schema đầy đủ.
  - `invoke_service(service_id, params)`: tool có phí, dùng `@x402/mcp`. Server trả `PaymentRequired`, client ký rồi gửi lại trong `_meta["x402/payment"]`. Kết quả kèm `_meta["x402/payment-response"]` (tx hash).
- Xác thực MCP (nếu cần danh tính agent ngoài ví): OAuth 2.1 theo MCP authorization, Client ID Metadata Documents. MVP có thể bỏ qua vì thanh toán x402 đã là "quyền truy cập".
- Đăng ký server lên **MCP Registry** chính thức (`registry.modelcontextprotocol.io`).

**2. Local Wallet Bridge (để các MCP host phổ biến "cắm vào là chạy")**

Claude Desktop, Cursor và phần lớn MCP host không tự ký thanh toán x402. Vì vậy cần một gói `npx @stellar-gateway/mcp` chạy qua stdio trên máy agent. Gói này:

- Giữ signer: secret key từ env ở MVP, sau này là session key của smart account.
- Proxy các meta-tool tới Remote MCP và tự xử lý 402 bằng `createx402MCPClient` + `ExactStellarScheme` (client).
- **Áp chính sách chi tiêu phía client**: `MAX_PRICE_PER_CALL`, `DAILY_BUDGET`, allowlist danh mục. Hook `onPaymentRequested` từ chối khi vượt ngưỡng.

**3. HTTP Catalog (cho framework tự code: LangGraph, OpenAI Agents SDK, script)**

- `GET /openapi.json`: OpenAPI 3.1, mỗi operation có phí mang `x-payment-info` (chuẩn discovery của MPP, validate bằng `npx mppx discover validate`).
- `GET /v1/services?query=...`: JSON catalog có phân trang.
- **x402 Bazaar**: Gateway expose `GET /discovery/resources` theo extension Bazaar của x402 v2, để các indexer/agent đang dùng Bazaar thấy toàn bộ service của marketplace.
- Đăng ký thêm lên MPPScan và các danh bạ x402 khi có MPP.

> Discovery chỉ mang tính tham khảo. Giá, token, network và thời hạn luôn lấy từ **402 Challenge** lúc chạy, không lấy từ catalog.

#### E. Ví của Agent & kiểm soát chi tiêu

- **MVP**: tài khoản `G...` với USDC trustline, key trong Local Wallet Bridge, ngân sách áp phía client. Khuyến nghị dùng ví riêng, chỉ nạp số USDC nhỏ.
- **Giai đoạn sau**: **OpenZeppelin Stellar Smart Account** (`C...`) với context rule chỉ cho `transfer` trên USDC SAC tới ví Treasury, spending-limit policy (ví dụ 20 USDC/ngày), có thời hạn và owner (passkey/multisig) thu hồi được. Ngân sách được **bắt buộc on-chain** thay vì chỉ ở client. Cần kiểm tra phiên bản `@x402/stellar` đã hỗ trợ đầy đủ payer là contract account (có issue về `authorizeEntry` override).
- Onboarding cho người dùng: hướng dẫn tạo ví, trustline, nạp USDC (testnet: Friendbot + Circle faucet).

#### F. Bảo mật & vận hành

- **Khoá**: Treasury (nhận và payout) tách khỏi hot key của payout worker. Payout lớn cần multisig.
- **Rate limiting & quota** theo payer và theo provider. Circuit breaker tự ẩn Provider khỏi kết quả search khi tỉ lệ lỗi cao.
- **Audit log** bất biến cho mọi request: `request_id`, payer, service, giá, trạng thái, tx hash.
- **Mainnet checklist**: `stellar:pubnet`, facilitator mainnet `https://channels.openzeppelin.com/x402` + API key mainnet, RPC provider riêng, USDC SAC `CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`, Treasury có trustline.

---

### 4. Mô hình dữ liệu (rút gọn)

| Bảng | Trường chính |
| --- | --- |
| `providers` | id, name, payout_address, verified_at, signing_mode (rfc9421 / hmac), status |
| `services` | id, provider_id, slug, category, description, endpoint_url, input_schema, output_schema, price_base_units, take_rate_bps, embedding (vector), status |
| `requests` | id, service_id, payer, payment_key (unique), state, upstream_status, latency_ms, settle_tx_hash, created_at |
| `ledger_entries` | id, request_id / payout_id, account (agent_payment / provider_payable / gateway_revenue / treasury), amount, direction |
| `payouts` | id, provider_id, amount, tx_hash, status |
| `service_stats` | service_id, success_rate, p95_latency, dispute_count, reputation_score |

---

### 5. Checklist phạm vi

| Hạng mục | MVP (làm ngay) | Để sau |
| --- | --- | --- |
| Registry | Postgres + pgvector, hybrid search | On-chain registry (Soroban) cho tính trung lập |
| Đăng ký Seller | REST API + form tối giản, xác minh domain, kiểm tra trustline | Dashboard analytics, KYC người bán, tự rút tiền theo yêu cầu |
| Xác thực Gateway → Provider | RFC 9421 Ed25519 (+ fallback HMAC) | mTLS cho provider doanh nghiệp |
| Thanh toán | x402 `exact` v2 qua OZ Channels, `payTo` = Treasury | MPP Session channel cho agent tần suất cao, scheme `upto` cho giá theo token (chưa có bản chính thức trên Stellar) |
| Chia doanh thu | Ledger kép + payout theo lô (≤100 op/tx) | Soroban splitter contract + scheme x402 tuỳ biến để tách on-chain nguyên tử |
| Hỗ trợ Agent | Remote MCP (spec 2026-07-28) + Local Wallet Bridge (npx) + OpenAPI 3.1 | SDK Python/Go, A2A agent card, tích hợp AP2 mandate |
| Discovery | MCP Registry, `/openapi.json`, `/discovery/resources` (Bazaar) | Xếp hạng theo reputation, gợi ý dịch vụ theo ngữ cảnh |
| Ví Agent | Tài khoản `G...` + budget phía client | Smart account với spending-limit policy, passkey |
| Streaming / job dài | Non-streaming, timeout < thời hạn auth | SSE settle-on-first-byte, MCP Tasks + upfront settle |
| Cold start | Tự list 2-3 dịch vụ mẫu (LLM qua OpenRouter, Search qua Tavily/Exa) | Chương trình thu hút seller, ưu đãi phí sàn |

---

### 6. Rủi ro & câu hỏi mở

- **Pháp lý của mô hình merchant of record**: Gateway giữ tiền của Provider trong thời gian ngắn. Cần xem xét yêu cầu cấp phép/KYC theo khu vực trước khi lên mainnet.
- **Giá cho LLM**: scheme `exact` là giá cố định. Với LLM, cần định giá theo `max_tokens` (giới hạn trên) cho tới khi có `upto` hoặc MPP Session.
- **Phụ thuộc facilitator**: OZ Channels là bên thứ ba. Chuẩn bị phương án self-facilitate (`@x402/stellar/exact/facilitator`) nếu cần độc lập.
- **Chi phí upstream khi settle thất bại**: Gateway đã gọi Provider nhưng không thu được tiền. Điều khoản cần quy định rõ Provider chỉ được trả cho request đã settle. Rủi ro này được giảm bằng verify trước và giới hạn concurrency theo payer.
