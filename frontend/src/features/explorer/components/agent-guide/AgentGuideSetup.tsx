import { SetupCode } from "@/features/explorer/components/setup-code/SetupCode";
import { bridgeCommand, bridgeConfig } from "@/features/explorer/helpers/agent-setup";

export function AgentGuideSetup({ gateway }: { gateway: string }) {
  return (
    <section
      id="setup"
      aria-labelledby="setup-title"
      className="min-w-0 scroll-mt-28 space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&_dd]:mt-2 [&_dd]:text-muted-foreground [&_dt]:text-brand-link [&>p]:text-muted-foreground"
    >
      <h2 id="setup-title" className="text-2xl font-semibold">
        1. Set up a local wallet bridge
      </h2>
      <p>
        Use a local checkout with Node.js 24+, the repository’s pinned pnpm, and dependencies
        installed. The bridge is not yet published to npm: do not use an npx installation command.
        Run the gateway separately. These commands use this site’s configured API URL, not a promise
        of a public deployment. Non-loopback gateways require HTTPS.
      </p>
      <SetupCode
        label="Build from the repository root"
        code="pnpm --filter @steai/wallet-bridge build"
      />
      <p>
        After building, choose one initialization command below, also from the repository root. Init
        creates a Testnet wallet, funds a missing account with Friendbot XLM, and establishes the
        pinned USDC trustline. Then manually send Testnet USDC to the printed public address using
        the{" "}
        <a className="underline" href="https://faucet.circle.com/">
          Circle faucet
        </a>
        . Friendbot does not supply USDC. Never import a valuable or mainnet wallet.
      </p>
      <SetupCode
        label="Claude Desktop setup (POSIX shell)"
        code={bridgeCommand(gateway, "claude")}
      />
      <SetupCode label="Cursor setup (POSIX shell)" code={bridgeCommand(gateway, "cursor")} />
      <p>
        These commands explicitly opt in to writing client configuration. To preview without
        writing, replace the client value with <code>print</code>. Unrelated settings are preserved,
        changed files get timestamped backups, and conflicting Steai entries are refused. Restart
        your client afterwards. Live Claude Desktop/Cursor interoperability has not yet been
        verified.
      </p>
      <SetupCode
        label="MCP configuration — use the absolute paths printed by init"
        code={bridgeConfig}
      />
      <p>
        The paths above are placeholders, not shell-expanded paths. Claude Desktop uses
        <code className="break-words">
          {" "}
          ~/Library/Application Support/Claude/claude_desktop_config.json
        </code>{" "}
        on macOS or <code className="break-words">
          %APPDATA%\Claude\claude_desktop_config.json
        </code>{" "}
        on Windows. Cursor uses <code>~/.cursor/mcp.json</code> in your user home.
      </p>
      <p>
        Share one <code>STEAI_HOME</code> across clients to share the ledger. It defaults to
        <code> ~/.steai</code>; overrides must be absolute. The home is private (<code>0700</code>),
        and the wallet key, config, ledger and replay material are private (<code>0600</code>).
        Never put a seed in MCP configuration, command arguments or environment variables. Import
        only through{" "}
        <code className="break-words">init --import-secret-file /absolute/private/seed-file</code>{" "}
        with an owned, non-symlink, 0600 file. The seed is never printed.
      </p>
    </section>
  );
}
