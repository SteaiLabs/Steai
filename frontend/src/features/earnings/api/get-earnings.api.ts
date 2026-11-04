import { z } from "zod";

import { get } from "@/lib/api";
import { AppError, toAppError } from "@/lib/app-error";

import { useAuthStore } from "@/stores/auth.store";

import {
  EarningsListInputSchema,
  EarningsPayoutsSchema,
  EarningsRequestsSchema,
  EarningsSummarySchema,
  type EarningsListInput,
  type EarningsPayouts,
  type EarningsRequests,
  type EarningsSummary
} from "@/features/earnings/schemas/earnings.schema";

const assertOwner = (ownerId: string): void => {
  const { hasHydrated, hasLoggedOut, session } = useAuthStore.getState();
  if (!hasHydrated || hasLoggedOut || !session || session.userId !== ownerId) {
    throw new AppError("Your account changed. Sign in again to view earnings.", 401);
  }
};

/** Reject results crossing an auth change, including one during an interceptor refresh. */
const getEarnings = async <Result>(
  path: string,
  schema: z.ZodType<Result>,
  ownerId: string,
  signal?: AbortSignal,
  input?: EarningsListInput
): Promise<Result> => {
  try {
    assertOwner(ownerId);
    const params = input ? EarningsListInputSchema.parse(input) : undefined;
    const response = await get<unknown>(path, { params, signal });
    assertOwner(ownerId);
    const result = schema.safeParse(response);
    if (!result.success) {
      throw new AppError("The earnings response was invalid. Please retry.");
    }
    return result.data;
  } catch (error) {
    throw toAppError(error);
  }
};

export const getEarningsSummary = (
  ownerId: string,
  signal?: AbortSignal
): Promise<EarningsSummary> =>
  getEarnings("/v1/provider/earnings/summary", EarningsSummarySchema, ownerId, signal);

export const getEarningsPayouts = (
  ownerId: string,
  input: EarningsListInput,
  signal?: AbortSignal
): Promise<EarningsPayouts> =>
  getEarnings("/v1/provider/earnings/payouts", EarningsPayoutsSchema, ownerId, signal, input);

export const getEarningsRequests = (
  ownerId: string,
  input: EarningsListInput,
  signal?: AbortSignal
): Promise<EarningsRequests> =>
  getEarnings("/v1/provider/earnings/requests", EarningsRequestsSchema, ownerId, signal, input);
