import Link from "next/link";

import { routes } from "@/config/routes";
import { env } from "@/env";

import { Eyebrow, PageHeader } from "@/components/shared";
import { Button } from "@/ui";
import { SetupCode } from "@/features/explorer/components/setup-code/setup-code";
import { GuideNav, GuideSection } from "@/features/guides/components/guide-section/guide-section";
import {
  PROVIDER_KIT_PACKAGE,
  providerVerifyExample,
  USDC_TESTNET_ISSUER
} from "@/features/guides/helpers/provider-snippets";

const sections: [string, string][] = [
  ["wallet", "1. Testnet wallet"],
  ["sign-in", "2. Sign in"],
  ["domain", "3. Verify your domain"],
  ["protect", "4. Verify gateway requests"],
  ["list", "5. List & publish"],
  ["earnings", "6. Earnings & payouts"],
  ["rules", "Response rules"]
];

export function ProviderGuide() {
  const api = env.NEXT_PUBLIC_API_URL;
  const info = new URL("/v1/gateway/info", api).href;

  return (
    <article className="container max-w-6xl space-y-10 py-12 text-sm leading-relaxed md:py-16">
      <div className="rounded-3xl border border-brand/15 bg-hero-glow p-6 sm:p-10">
        <PageHeader
          eyebrow={<Eyebrow>FOR PROVIDERS · STELLAR TESTNET ONLY</Eyebrow>}
          title="Sell your API to AI agents in about 15 minutes"
          description="List an endpoint once, set a fixed USDC price and get paid per successful request. No accounts, API keys or billing for your buyers: agents pay with x402 and the gateway pays you out in batches."
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={routes.dashboard.services}>Open Provider Portal</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.architecture}>How the gateway works</Link>
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <GuideNav label="Provider guide sections" items={sections} />
        <div className="min-w-0 space-y-6">
          <GuideSection id="wallet" title="1. Get a Testnet wallet that can receive USDC">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Install{" "}
                <a className="underline" href="https://www.freighter.app/">
                  Freighter
                </a>{" "}
                (or another Stellar wallet), create an account and switch the network to{" "}
                <strong>Testnet</strong>.
              </li>
              <li>
                Fund it with test XLM: use Freighter&apos;s &ldquo;Fund with Friendbot&rdquo; button
                or{" "}
                <a
                  className="underline"
                  href="https://lab.stellar.org/account/fund?network=testnet"
                >
                  Stellar Lab
                </a>
                .
              </li>
              <li>
                Add the Testnet <strong>USDC</strong> trustline (Freighter → Manage assets → add
                USDC, issuer <code className="break-all">{USDC_TESTNET_ISSUER}</code>). Payouts
                cannot reach a wallet without it, and the portal refuses to publish a service whose
                payout wallet cannot receive USDC.
              </li>
            </ol>
            <p>
              Your payout wallet may differ from your sign-in wallet. Testnet funds have no value
              and Testnet can be reset; never use a mainnet seed here.
            </p>
          </GuideSection>

          <GuideSection id="sign-in" title="2. Sign in to the Provider Portal">
            <p>
              Open the{" "}
              <Link className="underline" href={routes.dashboard.services}>
                Provider Portal
              </Link>{" "}
              and connect your wallet. You sign a SEP-10 challenge transaction: it proves you own
              the address and is never submitted to the network, so it costs nothing.
            </p>
          </GuideSection>

          <GuideSection id="domain" title="3. Prove you own the API domain">
            <p>
              On the <strong>Services</strong> page, use &ldquo;Verify a provider domain&rdquo; to
              add the host of your API (for example <code>api.example.com</code>). The portal shows
              a token. Serve it over HTTPS, then press <strong>Verify</strong>:
            </p>
            <SetupCode
              label="Verification file"
              code={`GET https://api.example.com/.well-known/steai-verification.txt
steai-verification=<token from the portal>`}
            />
            <p>
              Only verified hosts can be used as service endpoints. Keep the file in place; it is
              re-read only when you verify again.
            </p>
          </GuideSection>

          <GuideSection id="protect" title="4. Accept only requests signed by the gateway">
            <p>
              The gateway signs every paid request it forwards. Verify the signature with the
              open-source provider verification library before doing any work, so nobody can use
              your endpoint without paying through the gateway.
            </p>
            <SetupCode label="Install" code={`npm install ${PROVIDER_KIT_PACKAGE}`} />
            <SetupCode label="Node.js example" code={providerVerifyExample} />
            <p>
              Pin the gateway public key from{" "}
              <a className="break-all underline" href={info}>
                {info}
              </a>{" "}
              (<code>signingPublicKey</code>). Verify the exact raw body bytes and the original path
              + query; allow up to 300 seconds of clock skew by default. The request ID is stable
              for one paid call, so use it to de-duplicate work.
            </p>
          </GuideSection>

          <GuideSection id="list" title="5. List and publish a service">
            <p>
              In <strong>Services → New service</strong>, enter a name, a unique slug, a category, a
              description agents will read, JSON input/output examples, your endpoint URL on the
              verified host, a fixed <strong>USDC price per request</strong>, your payout wallet and
              a timeout (max 120 s). Save it as Draft, then <strong>Publish</strong>.
            </p>
            <p>
              Agents see one total price: your price plus the platform fee (10% by default). For a
              0.02 USDC price the agent pays 0.022 USDC and you earn 0.02 USDC. Active services
              appear immediately in the{" "}
              <Link className="underline" href={routes.services}>
                Service Explorer
              </Link>
              , the MCP <code>search_services</code> tool, the OpenAPI catalog and the x402 Bazaar
              list. Editing an Active service returns it to Draft until you publish again.
            </p>
          </GuideSection>

          <GuideSection id="earnings" title="6. Track earnings and payouts">
            <p>
              <Link className="underline" href={routes.dashboard.earnings}>
                Earnings
              </Link>{" "}
              shows every paid request with your share, the platform fee and its Stellar Expert
              link, your pending balance and your payout history. A background worker reconciles
              each payment with the on-chain USDC transfer, then pays all providers in batches (up
              to 100 payouts per Stellar transaction) on a schedule or when the pending total
              crosses a threshold. Each payout links to its transaction on Stellar Expert.
            </p>
          </GuideSection>

          <GuideSection id="rules" title="Response rules: you earn only on success">
            <dl className="space-y-4">
              <div>
                <dt>Success</dt>
                <dd>
                  HTTP 2xx with a JSON body (<code>application/json</code>), within your timeout and
                  under 1 MiB. Only then is the agent&apos;s payment settled and your share
                  recorded.
                </dd>
              </div>
              <div>
                <dt>Failure</dt>
                <dd>
                  Any non-2xx status, timeout, redirect, non-JSON or oversized response. The agent
                  is not charged and you earn nothing. Return an error whenever you could not
                  deliver a useful result.
                </dd>
              </div>
              <div>
                <dt>Duplicates</dt>
                <dd>
                  The gateway never charges an agent twice for the same request and serves retries
                  from the stored result without calling you again.
                </dd>
              </div>
            </dl>
          </GuideSection>
        </div>
      </div>
    </article>
  );
}
