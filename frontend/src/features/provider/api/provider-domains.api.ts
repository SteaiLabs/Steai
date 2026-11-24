import { api, get, post } from "@/lib/api";

import {
  ProviderDomainSchema,
  ProviderDomainsResponseSchema,
  type ProviderDomain
} from "@/features/provider/schemas/provider-domain.schema";

export const getProviderDomains = async (signal?: AbortSignal) => {
  const response = await get<unknown>("/v1/provider/domains", {
    params: { limit: 100, page: 1, order: "DESC" },
    signal
  });

  return ProviderDomainsResponseSchema.parse(response);
};

export const deleteProviderDomain = async (id: string): Promise<void> => {
  await api.delete<void>("/v1/provider/domains/" + encodeURIComponent(id));
};

export const createProviderDomain = async (host: string): Promise<ProviderDomain> => {
  const response = await post<unknown, { host: string }>("/v1/provider/domains", { host });
  return ProviderDomainSchema.parse(response);
};

export const verifyProviderDomain = async (id: string): Promise<ProviderDomain> => {
  const response = await api.post<unknown>(`/v1/provider/domains/${id}/verify`);
  return ProviderDomainSchema.parse(response.data);
};
