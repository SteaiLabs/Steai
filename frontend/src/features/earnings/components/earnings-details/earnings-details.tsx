import type { ReactElement } from "react";

import { env } from "@/env";

import { ExplorerLink } from "@/components/shared/explorer-link/explorer-link";

export function EarningsDate({ value }: { value: string | null }): ReactElement {
  if (value === null) return <span>Not recorded</span>;
  return (
    <time dateTime={value}>
      {new Date(value).toISOString().replace("T", " ").replace("Z", " UTC")}
    </time>
  );
}

export function EarningsTransaction({
  hash,
  network,
  label
}: {
  hash: string | null;
  network: string | null;
  label: string;
}): ReactElement {
  if (
    env.NEXT_PUBLIC_STELLAR_NETWORK !== "TESTNET" ||
    network !== "stellar:testnet" ||
    !hash ||
    !/^[a-fA-F0-9]{64}$/.test(hash)
  ) {
    return <span className="text-muted-foreground">No testnet link available</span>;
  }
  return (
    <ExplorerLink
      type="tx"
      id={hash}
      aria-label={`${label} on Stellar Testnet (opens in a new tab)`}
    >
      {label} ↗
    </ExplorerLink>
  );
}
