const root = ["wallet"] as const;

export const walletKeys = {
  all: root,
  network: () => [...root, "network"] as const,
  accounts: () => [...root, "accounts"] as const,
  accountStatus: (address: string) => [...walletKeys.accounts(), address] as const,
  fundAccount: () => [...root, "fund-account"] as const,
  addUsdcTrustline: () => [...root, "add-usdc-trustline"] as const,
  signAndSubmit: () => [...root, "sign-and-submit"] as const
};
