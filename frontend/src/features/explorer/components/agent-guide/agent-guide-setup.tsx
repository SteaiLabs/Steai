import { SetupCode } from "@/features/explorer/components/setup-code/setup-code";
import {
  bridgeCommand,
  bridgeConfig,
  checkoutBridgeCommands
} from "@/features/explorer/helpers/agent-setup";

export function AgentGuideSetup({ gateway }: { gateway: string }) {
  return (
    <section
      id="setup"
      aria-labelledby="setup-title"
      className="min-w-0 scroll-mt-28 space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&_dd]:mt-2 [&_dd]:text-muted-foreground [&_dt]:text-brand-link [&>p]:text-muted-foreground"
    >
      <h2 id="setup-title" className="text-2xl font-semibold">
        1. Set up the wallet bridge in one command
      </h2>
      <p>
        You need Node.js 24+ and nothing else. One command creates a private Testnet wallet on your
        machine, funds it with Friendbot XLM, adds the USDC trustline, and installs the MCP entry
        for your client. Pick the client you use:
      </p>
      <SetupCode
        label="Claude Desktop (macOS / Linux shell)"
        code={bridgeCommand(gateway, "claude")}
      />
      <SetupCode label="Cursor (macOS / Linux shell)" code={bridgeCommand(gateway, "cursor")} />
      <p>
        Then send Testnet USDC to the printed public address with the{" "}
        <a className="underline" href="https://faucet.circle.com/">
          Circle faucet
        </a>{" "}
        (choose Stellar Testnet) and restart the client. You never need XLM for payments: network
        fees are sponsored. Never import a valuable or mainnet wallet.
      </p>
      <p>
        The commands write client configuration on purpose. To preview without writing anything, use{" "}
        <code>--client print</code>. Unrelated settings are preserved, changed files get a
        timestamped backup, and a conflicting <code>steai</code> entry is refused. The installed
        entry looks like this:
      </p>
      <SetupCode label="MCP configuration installed by init" code={bridgeConfig} />
      <p>
        Claude Desktop uses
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
        Share one <code>STEAI_HOME</code> across clients to share the spending ledger. It defaults
        to <code>~/.steai</code>; overrides must be absolute. The home is private (<code>0700</code>
        ) and the wallet key, config, ledger and replay files are <code>0600</code>. Never put a
        seed in MCP configuration, command arguments or environment variables. Import an existing
        Testnet seed only with{" "}
        <code className="break-words">init --import-secret-file /absolute/private/seed-file</code>{" "}
        (owned, non-symlink, 0600). The seed is never printed.
      </p>
      <SetupCode
        label="Contributors: run from a repository checkout"
        code={checkoutBridgeCommands}
      />
    </section>
  );
}
