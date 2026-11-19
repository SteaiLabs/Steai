# STEAI

STEAI là một pnpm workspace monorepo gồm ứng dụng Next.js và API NestJS.

## Yêu cầu

- Node.js 24
- pnpm 12.16.1

## Cấu trúc

```text
backend/     NestJS API, worker và database integration
frontend/    Next.js web app (Provider Portal, Service Explorer)
packages/provider-kit/   Gateway signing/verification helpers
packages/wallet-bridge/  Local MCP server + testnet wallet + spending limits
```

## Bắt đầu

```bash
pnpm install
pnpm dev
```

Frontend chạy ở `http://localhost:3001`, backend ở cổng `3000`.

Các lệnh thường dùng:

```bash
pnpm dev:backend
pnpm dev:frontend
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

Chạy Postgres và Redis local:

```bash
docker compose -f backend/docker-compose.yml up -d
```

## Week 3: Agent discovery

- Service Explorer: [http://localhost:3001/services](http://localhost:3001/services)
- Agent guide: [http://localhost:3001/docs/agents](http://localhost:3001/docs/agents)
- OpenAPI catalog: [http://localhost:3000/v1/catalog/openapi.json](http://localhost:3000/v1/catalog/openapi.json)
- x402 Bazaar: [http://localhost:3000/discovery/resources](http://localhost:3000/discovery/resources)

Build bridge một lần, sau đó khởi tạo bằng một lệnh (chỉ Stellar Testnet):

```sh
pnpm --filter @zennomi/steai-wallet-bridge build
pnpm --filter @zennomi/steai-wallet-bridge exec node dist/cli.js init --gateway http://localhost:3000 --client print
```

Lệnh init tạo ví/trustline và in cấu hình Claude Desktop / Cursor; USDC được nạp thủ công qua Circle faucet. Dùng `--client claude` hoặc `--client cursor` khi muốn ghi cấu hình ứng dụng. Secret chỉ nằm trong file private, không nằm trong MCP config. Package **chưa publish npm**.

Xem [Week 3 runbook](docs/week-3-runbook.md) và [wallet bridge README](packages/wallet-bridge/README.md) để cấu hình ngân sách, danh mục cho phép và khôi phục pending payment. Không gọi lại bằng yêu cầu mới khi kết quả thanh toán chưa rõ.

## Dependency và workspace

Dùng filter khi thêm dependency cho một package:

```bash
pnpm --filter @steai/backend add <package>
pnpm --filter @steai/frontend add <package>
```

Dependency dùng chung nên khai báo qua `catalog` trong `pnpm-workspace.yaml`. Chưa tạo `packages/shared` cho tới khi có contract bindings hoặc schema thực sự dùng chung.

## Commit

Commit dùng Conventional Commits với scope bắt buộc: `backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps`, hoặc `docs`.
