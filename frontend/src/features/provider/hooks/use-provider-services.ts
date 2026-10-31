"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createProviderDomain,
  getProviderDomains,
  verifyProviderDomain
} from "@/features/provider/api/provider-domains.api";
import {
  createProviderService,
  getProviderServices,
  publishProviderService
} from "@/features/provider/api/provider-services.api";
import type { CreateProviderService } from "@/features/provider/schemas/provider-service.schema";

const providerServicesKey = ["provider", "services"] as const;
const providerDomainsKey = ["provider", "domains"] as const;

export const useProviderServices = () =>
  useQuery({
    queryKey: providerServicesKey,
    queryFn: ({ signal }) => getProviderServices(signal)
  });

export const useProviderDomains = () =>
  useQuery({
    queryKey: providerDomainsKey,
    queryFn: ({ signal }) => getProviderDomains(signal)
  });

export const useCreateProviderDomain = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (host: string) => createProviderDomain(host),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: providerDomainsKey })
  });
};

export const useVerifyProviderDomain = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => verifyProviderDomain(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: providerDomainsKey });
      void queryClient.invalidateQueries({ queryKey: providerServicesKey });
    }
  });
};

export const useCreateProviderService = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateProviderService) => createProviderService(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: providerServicesKey })
  });
};

export const usePublishProviderService = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => publishProviderService(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: providerServicesKey })
  });
};
