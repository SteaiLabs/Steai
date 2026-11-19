# Publishing the npm packages

Two workspace packages are published manually to the public npm registry under the `@zennomi` scope:

| Package | Directory | Used by |
| --- | --- | --- |
| `@zennomi/steai-provider-kit` | `packages/provider-kit` | providers verifying gateway signatures (`npm install`) |
| `@zennomi/steai-wallet-bridge` | `packages/wallet-bridge` | agents (`npx -y @zennomi/steai-wallet-bridge@<version> init`) |

Always publish with **pnpm**, not `npm publish`: pnpm rewrites the `catalog:` dependency versions to real ranges in the published `package.json`. `prepack` builds `dist/` automatically; only `dist/`, `README.md` and `package.json` are included.

## One-time setup

1. Create or sign in to the npm account that owns the `zennomi` scope (the user scope `@zennomi` belongs to the npm user `zennomi`; for an organization, create the `zennomi` org first).
2. Enable two-factor authentication (recommended for publishing).
3. On your machine:

   ```sh
   npm login            # opens the browser; completes 2FA
   npm whoami           # must print the scope owner
   ```

## Release checklist

From a clean, up-to-date `main` with CI green:

```sh
pnpm install --frozen-lockfile
for p in @zennomi/steai-provider-kit @zennomi/steai-wallet-bridge; do
  pnpm --filter $p typecheck && pnpm --filter $p lint:ci && pnpm --filter $p test && pnpm --filter $p build
done

# Inspect exactly what will be uploaded (no network writes)
pnpm --filter @zennomi/steai-provider-kit publish --dry-run --access public
pnpm --filter @zennomi/steai-wallet-bridge publish --dry-run --access public

# Publish (add --otp <code> if npm asks for a one-time password)
pnpm --filter @zennomi/steai-provider-kit publish --access public
pnpm --filter @zennomi/steai-wallet-bridge publish --access public
```

pnpm refuses to publish from a dirty tree or a branch other than `main`; do not bypass that with `--no-git-checks` for real releases.

## Verify the release

```sh
npm view @zennomi/steai-provider-kit version
npm view @zennomi/steai-wallet-bridge version

npx -y @zennomi/steai-wallet-bridge@0.1.0 --version         # prints 0.1.0
STEAI_HOME=$(mktemp -d)/home npx -y @zennomi/steai-wallet-bridge@0.1.0 \
  init --gateway https://api-steai.zenno.moe --client print   # new Testnet wallet + config

mkdir /tmp/kit-check && cd /tmp/kit-check && npm init -y >/dev/null \
  && npm install @zennomi/steai-provider-kit \
  && node --input-type=module -e 'import { verifyGatewayRequest } from "@zennomi/steai-provider-kit"; console.log(typeof verifyGatewayRequest)'
```

Then re-run the public smoke test through the published bridge (see [week-4-runbook.md](week-4-runbook.md#4-run-the-smoke-test)) with `--use-npx`, and update [evidence.md](evidence.md).

## Releasing a new version

1. Bump `version` in the package's `package.json`.
2. For the wallet bridge, also bump `VERSION` in `packages/wallet-bridge/src/index.ts` (the generated MCP config pins `@zennomi/steai-wallet-bridge@<VERSION>`), the version in `packages/wallet-bridge/test/client-config.test.mjs`, `BRIDGE_PACKAGE` in `frontend/src/features/explorer/helpers/agent-setup.ts`, and the `@0.1.0` examples in the READMEs and docs.
3. Commit (`chore(shared): release wallet-bridge x.y.z`), merge, wait for CI, then follow the release checklist. Published versions are immutable: never reuse a version number.
