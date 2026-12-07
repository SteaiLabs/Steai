import { SetupCode } from "@/features/explorer/components/setup-code/setup-code";
import { bridgeCli } from "@/features/explorer/helpers/agent-setup";

export function AgentGuideSafety() {
  return (
    <section
      id="limits"
      aria-labelledby="limits-title"
      className="min-w-0 scroll-mt-28 space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8 [&_dd]:mt-2 [&_dd]:text-muted-foreground [&_dt]:text-brand-link [&>p]:text-muted-foreground"
    >
      <h2 id="limits-title" className="text-2xl font-semibold">
        3. Set limits and recover safely
      </h2>
      <p>
        The setup examples cap each call at 0.05 USDC and daily spending at 0.50 USDC. All caps use
        the total price: provider price plus platform fee. The lower of local max-per-call and tool
        maxPrice applies; a tool can only tighten the cap. Category policy must also allow the call.
        Before authorization the bridge revalidates policy, catalog price/category and the actual
        x402 payment challenge.
      </p>
      <p>
        Daily accounting uses UTC: confirmed spend today plus{" "}
        <strong>all unresolved reservations, including earlier days</strong>, consumes the budget.
        Midnight does not free an unknown payment. Delayed confirmation counts when recorded.
        Remaining budget is a policy number, not your on-chain USDC balance.
      </p>
      <SetupCode
        label="Inspect and update policy"
        code={[
          bridgeCli("status"),
          bridgeCli("limits --daily-budget 0.25"),
          bridgeCli("limits --max-per-call 0.02 --categories llm,demo"),
          bridgeCli("limits --categories ''")
        ].join("\n")}
      />
      <p>
        Amounts are nonnegative decimal USDC strings with at most seven decimal places; zero caps
        block new paid calls. An empty category list allows all. Unspecified policy is retained and
        history is never reset. Lowering a cap below committed spend blocks further spending but
        cannot cancel an existing authorization.
      </p>
      <p>
        <strong>Pending is not failure. Never retry it with a new slug/input call.</strong> A
        success result contains charged status, amount, reservation/request IDs and transaction
        details. Only a conclusive <code>not_charged</code> outcome releases the reservation. A
        pending or
        <code> charged: unknown</code> outcome is not proof of failure and has no automatic refund
        or release, even after a timeout or signing error.
      </p>
      <SetupCode
        label="Recover with call_service — reuse the original reservation"
        code={'{ "reservationId": "the-original-reservation-uuid" }'}
      />
      <SetupCode
        label="Only when needsInputForReplay is true — supply the exact original input"
        code={
          '{ "reservationId": "the-original-reservation-uuid", "input": { "text": "Text to summarize" } }'
        }
      />
      <p>
        Do not include slug or maxPrice during recovery. Known request IDs use status lookup;
        otherwise the bridge can replay the saved authorization with the same idempotency key,
        result token and original body, not a new authorization. Input must match its original
        fingerprint. Keep the original input securely: the bridge does not store plaintext request
        bodies. If the tool response was lost, CLI status lists safe pending reservation IDs.
      </p>
      <p>
        Limits are local software policy, not on-chain security or production custody. Processes
        with key access can spend outside the bridge; a different home has a separate ledger. Use
        one shared home, protect files and backups, and never swap keys, repoint the gateway, or
        delete history to bypass checks. The ledger has a 500 lifetime reservation-entry cap,
        including resolved entries, with no pruning or archival command. Plan an audited migration
        before reaching it.
      </p>
    </section>
  );
}
