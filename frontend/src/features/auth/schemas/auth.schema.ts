import { z } from "zod";

import { AuthSessionSchema } from "@/lib/auth-session";

/** SEP-10 challenge issued by the gateway for the wallet to sign. */
export const StellarChallengeSchema = z.object({
  transaction: z.string().min(1),
  networkPassphrase: z.string().min(1)
});
export type StellarChallenge = z.infer<typeof StellarChallengeSchema>;

/** Signed challenge sent back to `/v1/auth/stellar/login`. */
export const StellarLoginSchema = z.object({
  transaction: z.string().min(1)
});
export type StellarLoginValues = z.infer<typeof StellarLoginSchema>;

export const SignInResponseSchema = AuthSessionSchema;
export type SignInResponse = z.infer<typeof SignInResponseSchema>;

/** Response of the token refresh endpoint used by the axios interceptor. */
export const RefreshTokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenExpires: z.number().int().positive()
});
