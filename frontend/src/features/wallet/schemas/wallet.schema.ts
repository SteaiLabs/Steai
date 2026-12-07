import { z } from "zod";

const nonEmpty = z.string().min(1);

export const StellarAddressSchema = nonEmpty;

/** Circle Testnet USDC as both a classic asset (code + issuer) and its SAC contract. */
const UsdcAssetSchema = z.object({
  code: nonEmpty,
  issuer: nonEmpty,
  contractId: nonEmpty
});

/** An unsigned XDR envelope plus the passphrase the wallet must sign it for. */
const UnsignedTransactionSchema = z.object({
  transaction: nonEmpty,
  networkPassphrase: nonEmpty
});

// GET /v1/stellar/network
export const StellarNetworkResponseSchema = z.object({
  network: z.enum(["TESTNET", "PUBLIC"]),
  networkPassphrase: nonEmpty,
  explorerUrl: z.url(),
  usdc: UsdcAssetSchema.extend({ decimals: z.number().int().positive() }),
  friendbotEnabled: z.boolean()
});

// GET /v1/stellar/accounts/:address
export const StellarAccountStatusSchema = z.object({
  address: nonEmpty,
  exists: z.boolean(),
  xlm: z.object({ balance: nonEmpty, minimumBalance: nonEmpty }).nullable(),
  usdc: UsdcAssetSchema.extend({
    hasTrustline: z.boolean(),
    authorized: z.boolean(),
    balance: nonEmpty
  }),
  canReceiveUsdc: z.boolean(),
  explorerUrl: z.url()
});

// POST /v1/stellar/accounts/me/usdc-trustline
export const StellarTrustlineResponseSchema = UnsignedTransactionSchema;

// POST /v1/stellar/accounts/me/fund (Friendbot payload is passed through)
export const StellarFundAccountResponseSchema = z
  .object({ status: nonEmpty, txHash: nonEmpty })
  .passthrough();

// POST /v1/stellar/transactions
export const StellarTransactionRequestSchema = z.object({ transaction: nonEmpty });
export const StellarTransactionResponseSchema = z.object({
  hash: nonEmpty,
  status: z.enum(["SUCCESS", "FAILED", "PENDING"]),
  ledger: z.number().int().optional(),
  explorerUrl: z.url()
});

export const SignAndSubmitInputSchema = UnsignedTransactionSchema;

export type StellarNetworkResponse = z.infer<typeof StellarNetworkResponseSchema>;
export type StellarAccountStatus = z.infer<typeof StellarAccountStatusSchema>;
export type StellarTrustlineResponse = z.infer<typeof StellarTrustlineResponseSchema>;
export type StellarFundAccountResponse = z.infer<typeof StellarFundAccountResponseSchema>;
export type StellarTransactionRequest = z.infer<typeof StellarTransactionRequestSchema>;
export type StellarTransactionResponse = z.infer<typeof StellarTransactionResponseSchema>;
export type SignAndSubmitInput = z.infer<typeof SignAndSubmitInputSchema>;
