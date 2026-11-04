"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { useAuthStore } from "@/stores/auth.store";

import {
  getEarningsPayouts,
  getEarningsRequests,
  getEarningsSummary
} from "@/features/earnings/api/get-earnings.api";
import { earningsKeys } from "@/features/earnings/api/query-keys";
import type {
  EarningsListInput,
  EarningsPayouts,
  EarningsRequests,
  EarningsSummary
} from "@/features/earnings/schemas/earnings.schema";

const useIsCurrentOwner = (ownerId: string): boolean =>
  useAuthStore(
    (state) =>
      state.hasHydrated &&
      !state.hasLoggedOut &&
      state.session?.userId === ownerId &&
      Boolean(state.session?.accessToken)
  );

export const useEarningsSummary = (ownerId: string): UseQueryResult<EarningsSummary> =>
  useQuery({
    queryKey: earningsKeys.summary(ownerId),
    queryFn: ({ signal }) => getEarningsSummary(ownerId, signal),
    enabled: useIsCurrentOwner(ownerId),
    gcTime: 0,
    retry: false
  });

export const useEarningsPayouts = (
  ownerId: string,
  input: EarningsListInput
): UseQueryResult<EarningsPayouts> =>
  useQuery({
    queryKey: earningsKeys.payouts(ownerId, input),
    queryFn: ({ signal }) => getEarningsPayouts(ownerId, input, signal),
    enabled: useIsCurrentOwner(ownerId),
    gcTime: 0,
    retry: false
  });

export const useEarningsRequests = (
  ownerId: string,
  input: EarningsListInput
): UseQueryResult<EarningsRequests> =>
  useQuery({
    queryKey: earningsKeys.requests(ownerId, input),
    queryFn: ({ signal }) => getEarningsRequests(ownerId, input, signal),
    enabled: useIsCurrentOwner(ownerId),
    gcTime: 0,
    retry: false
  });
