export enum StellarNetwork {
  TESTNET = 'TESTNET',
  PUBLIC = 'PUBLIC',
}

/** Network endpoints and the USDC asset the gateway settles in. */
export type StellarConfig = {
  network: StellarNetwork;
  networkPassphrase: string;
  rpcUrl: string;
  /** Testnet only. */
  friendbotUrl?: string;
  explorerUrl: string;
  usdcCode: string;
  usdcIssuer: string;
  /** Stellar Asset Contract id; derived from code + issuer when unset. */
  usdcContractId?: string;
};
