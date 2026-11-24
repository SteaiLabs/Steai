"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getGatewayInfo } from "@/features/provider/api/gateway-info.api";
import {
  createProviderDomain,
  deleteProviderDomain,
  getProviderDomains,
  verifyProviderDomain
} from "@/features/provider/api/provider-domains.api";
import {
  createProviderService,
  deleteProviderService,
  getProviderService,
  getProviderServices,
  publishProviderService,
  updateProviderService
} from "@/features/provider/api/provider-services.api";
import { providerKeys } from "@/features/provider/api/query-keys";
import type {
  ProviderServicePayload,
  UpdateProviderService
} from "@/features/provider/schemas/provider-service.schema";

export const useProviderServices = () =>
  useQuery({
    queryKey: providerKeys.services,
    queryFn: ({ signal }) => getProviderServices(signal)
  });

export const useProviderService = (id: string) =>
  useQuery({
    queryKey: providerKeys.service(id),
    queryFn: ({ signal }) => getProviderService(id, signal),
    retry: false
  });

export const useGatewayInfo = () =>
  useQuery({
    queryKey: providerKeys.gatewayInfo,
    queryFn: ({ signal }) => getGatewayInfo(signal)
  });

export const useProviderDomains = () =>
  useQuery({
    queryKey: providerKeys.domains,
    queryFn: ({ signal }) => getProviderDomains(signal)
  });

export const useCreateProviderDomain = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (host: string) => createProviderDomain(host),
    onSuccess: () => client.invalidateQueries({ queryKey: providerKeys.domains })
  });
};

export const useDeleteProviderDomain = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteProviderDomain,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: providerKeys.domains }),
        client.invalidateQueries({ queryKey: providerKeys.services })
      ])
  });
};

export const useVerifyProviderDomain = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => verifyProviderDomain(id),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: providerKeys.domains }),
        client.invalidateQueries({ queryKey: providerKeys.services })
      ])
  });
};

export const useCreateProviderService = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ProviderServicePayload) => createProviderService(input),
    onSuccess: () => client.invalidateQueries({ queryKey: providerKeys.services })
  });
};

export const useDeleteProviderService = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteProviderService,
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: providerKeys.service(id), exact: true });
      return client.invalidateQueries({ queryKey: providerKeys.services });
    }
  });
};

export const useUpdateProviderService = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProviderService }) =>
      updateProviderService(id, input),
    onSuccess: (service) => {
      client.setQueryData(providerKeys.service(service.id), service);
      return Promise.all([
        client.invalidateQueries({ queryKey: providerKeys.service(service.id) }),
        client.invalidateQueries({ queryKey: providerKeys.services })
      ]);
    }
  });
};

export const usePublishProviderService = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => publishProviderService(id),
    onSuccess: (service) => {
      client.setQueryData(providerKeys.service(service.id), service);
      return Promise.all([
        client.invalidateQueries({ queryKey: providerKeys.service(service.id) }),
        client.invalidateQueries({ queryKey: providerKeys.services })
      ]);
    }
  });
};
