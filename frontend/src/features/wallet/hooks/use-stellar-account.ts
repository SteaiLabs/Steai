"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/lib/auth-store";

import { walletKeys } from "@/features/wallet/api/query-keys";
import { addUsdcTrustline, fundAccount, getAccountStatus } from "@/features/wallet/api/stellar.api";

/** Readiness of a Stellar account (exists, XLM, USDC trustline); waits for the auth session. */
export const useAccountStatus = (address: string) => {
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);

  return useQuery({
    queryKey: walletKeys.accountStatus(address),
    queryFn: ({ signal }) => getAccountStatus(address, signal),
    enabled: hasHydrated && Boolean(session?.accessToken) && Boolean(address)
  });
};

/** Friendbot funding; refreshes every cached account status on success. */
export const useFundAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: walletKeys.fundAccount(),
    mutationFn: fundAccount,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: walletKeys.accounts() })
  });
};

/** Builds the USDC trustline XDR; signing happens in useSignAndSubmit. */
export const useAddUsdcTrustline = () =>
  useMutation({
    mutationKey: walletKeys.addUsdcTrustline(),
    mutationFn: addUsdcTrustline
  });
