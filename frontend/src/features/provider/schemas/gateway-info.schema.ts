import { z } from "zod";

export const GatewayInfoSchema = z.object({
  network: z.string(),
  treasuryAddress: z.string().nullable().optional(),
  signingPublicKey: z.string().nullable().optional(),
  platformFeeBps: z.number().int().nonnegative().safe(),
  paymentAsset: z.string(),
  status: z.enum(["available", "unavailable"])
});
