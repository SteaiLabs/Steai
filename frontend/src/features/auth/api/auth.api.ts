import { get, post } from "@/lib/api";
import { UserSchema, type User } from "@/lib/schemas/user";

import {
  SignInResponseSchema,
  StellarChallengeSchema,
  StellarLoginSchema,
  type SignInResponse,
  type StellarChallenge,
  type StellarLoginValues
} from "@/features/auth/schemas/auth.schema";

/** SEP-10 step 1: the gateway returns a challenge transaction for the wallet to sign. */
export const getStellarChallenge = async (address: string): Promise<StellarChallenge> =>
  StellarChallengeSchema.parse(
    await post<unknown, { address: string }>("/v1/auth/stellar/challenge", { address })
  );

/** SEP-10 step 2: exchange the signed challenge for an access/refresh token pair. */
export const stellarSignIn = async (payload: StellarLoginValues): Promise<SignInResponse> => {
  const body = StellarLoginSchema.parse(payload);

  return SignInResponseSchema.parse(
    await post<unknown, StellarLoginValues>("/v1/auth/stellar/login", body)
  );
};

export const getCurrentUser = async (signal?: AbortSignal): Promise<User> =>
  UserSchema.parse(await get<unknown>("/v1/users/me", { signal }));

/** Revokes the current session on the server. */
export const logout = async (): Promise<void> => {
  await post<void>("/v1/auth/logout");
};
