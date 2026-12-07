import { get, post } from "@/lib/api";

import {
  StellarAccountStatusSchema,
  StellarAddressSchema,
  StellarFundAccountResponseSchema,
  StellarNetworkResponseSchema,
  StellarTransactionRequestSchema,
  StellarTransactionResponseSchema,
  StellarTrustlineResponseSchema,
  type StellarAccountStatus,
  type StellarFundAccountResponse,
  type StellarNetworkResponse,
  type StellarTransactionRequest,
  type StellarTransactionResponse,
  type StellarTrustlineResponse
} from "@/features/wallet/schemas/wallet.schema";

/** Client for the gateway's `/v1/stellar` endpoints (Testnet account helpers). */

export const getStellarNetwork = async (signal?: AbortSignal): Promise<StellarNetworkResponse> =>
  StellarNetworkResponseSchema.parse(await get<unknown>("/v1/stellar/network", { signal }));

export const getAccountStatus = async (
  address: string,
  signal?: AbortSignal
): Promise<StellarAccountStatus> => {
  const account = encodeURIComponent(StellarAddressSchema.parse(address));
  const response = await get<unknown>(`/v1/stellar/accounts/${account}`, { signal });

  return StellarAccountStatusSchema.parse(response);
};

/** Friendbot funding for the signed-in wallet. */
export const fundAccount = async (): Promise<StellarFundAccountResponse> =>
  StellarFundAccountResponseSchema.parse(await post<unknown>("/v1/stellar/accounts/me/fund"));

/** Returns an unsigned changeTrust XDR for the signed-in wallet to sign. */
export const addUsdcTrustline = async (): Promise<StellarTrustlineResponse> =>
  StellarTrustlineResponseSchema.parse(
    await post<unknown>("/v1/stellar/accounts/me/usdc-trustline")
  );

export const submitTransaction = async (
  input: StellarTransactionRequest,
  signal?: AbortSignal
): Promise<StellarTransactionResponse> => {
  const body = StellarTransactionRequestSchema.parse(input);
  const response = await post<unknown, StellarTransactionRequest>(
    "/v1/stellar/transactions",
    body,
    {
      signal
    }
  );

  return StellarTransactionResponseSchema.parse(response);
};
