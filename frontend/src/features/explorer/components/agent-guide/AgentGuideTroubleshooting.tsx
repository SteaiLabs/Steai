export function AgentGuideTroubleshooting() {
  return (
    <section
      id="troubleshooting"
      aria-labelledby="troubleshooting-title"
      className="min-w-0 scroll-mt-28 space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&_dd]:mt-2 [&_dd]:text-muted-foreground [&_dt]:text-brand-link [&>p]:text-muted-foreground"
    >
      <h2 id="troubleshooting-title" className="text-2xl font-semibold">
        Troubleshooting
      </h2>
      <dl className="space-y-5">
        <div>
          <dt className="font-semibold">Init, Friendbot or trustline setup failed</dt>
          <dd>
            Confirm Node.js 24+ and that npx can download packages, check gateway/Testnet RPC
            reachability and use HTTPS for a remote gateway. Retry init with the same STEAI_HOME;
            repeated init preserves identity and policy. Friendbot funds missing accounts only.
            Complete the trustline setup before manually sending Circle faucet USDC. Testnet may
            reset; never replace this with mainnet funding.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Client does not show the tools</dt>
          <dd>
            Make sure npx is on the PATH the client sees (GUI apps may not load your shell profile;
            use the absolute npx path if needed) and STEAI_HOME is the absolute path printed by
            init, then fully restart the client. Review an existing conflicting steai entry instead
            of overwriting it blindly. Run serve as the MCP process; stdout is reserved for JSON-RPC
            and diagnostics go to stderr. Run status/init in a separate terminal, not on the
            protocol stream.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Blocked by policy or insufficient funds</dt>
          <dd>
            Inspect CLI status, total fee-inclusive price, category policy and unresolved
            reservations. Wallet USDC and remaining daily budget are different checks; XLM total
            balance includes minimum reserves. Review limits explicitly in the CLI, or fund Testnet
            USDC manually. Never create another home or delete the ledger to bypass a block.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">HTTP 429 or service temporarily unavailable</dt>
          <dd>
            Stop rapid retries and respect Retry-After when provided. Discovery can be retried after
            waiting. If a paid attempt may have authorized payment, keep its reservation and recover
            it; a 429, timeout or malformed response alone is not proof of no charge. Do not issue a
            fresh purchase to work around throttling.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Unknown charge, recovery unavailable or input mismatch</dt>
          <dd>
            Preserve the same home, original input and reservation ID. Use call_service with
            reservationId, not a new slug/input call. Status RPC uncertainty is an error, not a zero
            balance or no-charge result. Retry recovery later if unavailable. If replay requests
            input, supply the exact original JSON; do not guess. Unresolved reservations continue to
            consume budget.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">
            Unsafe permissions, corrupt state, backward clock or stale lock
          </dt>
          <dd>
            The bridge fails closed. Stop all processes using the home and investigate with operator
            review and a trusted, consistent backup. Stale locks are not automatically stolen. Do
            not delete locks or history to bypass policy, overwrite newer pending history, or
            manufacture no-charge evidence. Reaching the 500-entry lifetime cap also requires an
            audited migration, not history deletion.
          </dd>
        </div>
      </dl>
    </section>
  );
}
