export type X402Network = 'stellar:testnet' | 'stellar:pubnet';

export type X402Config = {
  network: X402Network;
  facilitatorUrl: string;
  facilitatorApiKey?: string;
  facilitatorTimeoutMs: number;
  settleTimeoutMs: number;
  maxConcurrentPerPayer: number;
  gatewayTreasuryAddress?: string;
  gatewaySigningSecret?: string;
  platformFeeBps: number;
  maxResponseBytes: number;
  allowInsecureProviderUrls: boolean;
};
