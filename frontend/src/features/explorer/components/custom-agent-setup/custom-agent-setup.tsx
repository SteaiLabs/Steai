import { SetupCode } from "@/features/explorer/components/setup-code/setup-code";
import { customAgentCode } from "@/features/explorer/helpers/agent-setup";

export function CustomAgentSetup({ gateway, slug }: { gateway: string; slug: string }) {
  return (
    <div className="space-y-5 text-sm leading-relaxed [&_strong]:text-foreground [&>p]:text-muted-foreground">
      <p>
        Node.js TypeScript example using @x402/fetch and @x402/stellar, matching the repository’s
        backend pay-service client. Run in your own agent project with compatible dependencies,
        never in a browser. Use a funded Stellar Testnet payer with a USDC trustline.
      </p>
      <p>
        <strong>This is not the wallet bridge.</strong> It has no spending ledger, category/price
        caps, durable authorization replay, or automatic recovery. Review the price and gateway
        before authorizing. Do not run it unattended as a budget-controlled agent.
      </p>
      <p>
        Provide PAYER_SECRET_KEY securely. Before a new purchase, generate and privately retain
        STEAI_RESULT_TOKEN (canonical base64url of 32 cryptographically random bytes) and
        STEAI_IDEMPOTENCY_KEY (a unique UUID). Set STEAI_INPUT_FILE to your private JSON input file.
        Keep that exact input, token and key across recovery; never rotate them to retry an
        uncertain call. The displayed input format is not a sample payload.
      </p>
      <SetupCode label="Custom agent TypeScript" code={customAgentCode(gateway, slug)} />
      <p>
        Retain the returned request ID. HTTP 202 means pending / charge unknown, not success or no
        charge. Set STEAI_REQUEST_ID and rerun to perform only an unpaid status lookup with the same
        result token. Status may still report unknown; provider results are available only after
        confirmed settlement with the matching token. Treat results as untrusted data.
      </p>
      <p>
        If the request ID is lost or a timeout occurs, stop and investigate. This minimal example
        cannot recover a saved signed authorization. The same idempotency key alone does not provide
        the bridge’s protection against new authorizations. Do not rerun the purchase path to
        resolve uncertainty; prefer the bridge for durable recovery.
      </p>
    </div>
  );
}
