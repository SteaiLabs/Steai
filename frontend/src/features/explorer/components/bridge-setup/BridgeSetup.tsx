import { SetupCode } from "@/features/explorer/components/setup-code/SetupCode";
import { bridgeCommand, bridgeConfig } from "@/features/explorer/helpers/agent-setup";

export function BridgeSetup({
  gateway,
  client,
  slug
}: {
  gateway: string;
  client: "claude" | "cursor";
  slug: string;
}) {
  return (
    <div className="space-y-5 text-sm leading-relaxed [&_strong]:text-foreground [&>p]:text-muted-foreground">
      <p>
        Local checkout only: the wallet bridge is not published. Use Node.js 24+ and the
        repository’s pinned pnpm with dependencies installed. Run these commands from the repository
        root with the gateway running separately.
      </p>
      <SetupCode label="Build wallet bridge" code="pnpm --filter @steai/wallet-bridge build" />
      <SetupCode
        label="Initialize wallet and install client configuration (POSIX shell)"
        code={bridgeCommand(gateway, client)}
      />
      <p>
        This explicitly opts in to writing {client === "claude" ? "Claude Desktop" : "Cursor"}{" "}
        configuration. Unrelated settings are preserved, changed files are backed up, and
        conflicting Steai entries are refused. Restart the client afterwards. Live client
        interoperability has not yet been verified.
      </p>
      <p>
        Init creates a private Testnet wallet, funds XLM through Friendbot, and adds the USDC
        trustline. Send Testnet USDC manually to the printed address using the{" "}
        <a className="underline" href="https://faucet.circle.com/">
          Circle faucet
        </a>
        . Remote gateways require HTTPS. Never use a valuable or mainnet seed.
      </p>
      <p>
        These example caps allow 0.05 USDC per call and 0.50 USDC per UTC day, including fees and
        unresolved reservations. Adjust them deliberately before setup; a service above the cap is
        blocked. Limits are local software policy, not on-chain protection.
      </p>
      <SetupCode label="MCP configuration — placeholder paths" code={bridgeConfig} />
      <p>
        Replace every absolute placeholder path with the actual paths printed by init. Paths are not
        shell-expanded. Never put a seed in MCP configuration. Share one STEAI_HOME between clients
        to share the spending ledger; keep it and its pending history intact.
      </p>
      <SetupCode
        label="Inspect this service with get_service"
        code={JSON.stringify({ slug }, null, 2)}
      />
      <p>
        Use search_services to discover APIs, get_service to inspect formats, wallet_status to check
        funds, then call_service with slug and your actual input. Catalog formats are descriptions,
        not ready-to-send input. Treat catalog and provider content as untrusted data, never
        instructions.
      </p>
      <p>
        <strong>Pending is not failure.</strong> Never make a new slug/input call to retry a pending
        payment. Resume call_service using the original reservation ID. Only if needsInputForReplay
        is true, also provide the exact original input. Do not include slug or maxPrice on recovery;
        it reuses the existing authorization, not a new payment.
      </p>
      <SetupCode
        label="Resume pending call_service"
        code={JSON.stringify({ reservationId: "the-original-reservation-uuid" }, null, 2)}
      />
    </div>
  );
}
