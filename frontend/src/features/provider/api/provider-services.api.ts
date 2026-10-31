import { api, get, post } from "@/lib/api";

import {
  CreateProviderServiceSchema,
  ProviderServiceSchema,
  ProviderServicesResponseSchema,
  type CreateProviderService,
  type ProviderService,
  type ProviderServicesResponse
} from "@/features/provider/schemas/provider-service.schema";

export const getProviderServices = async (
  signal?: AbortSignal
): Promise<ProviderServicesResponse> => {
  const response = await get<unknown>("/v1/provider/services", {
    params: { limit: 100, page: 1, order: "DESC" },
    signal
  });

  return ProviderServicesResponseSchema.parse(response);
};

export const createProviderService = async (
  input: CreateProviderService
): Promise<ProviderService> => {
  const payload = CreateProviderServiceSchema.parse(input);
  const response = await post<unknown, CreateProviderService>("/v1/provider/services", payload);

  return ProviderServiceSchema.parse(response);
};

export const publishProviderService = async (id: string): Promise<ProviderService> => {
  const response = await api.post<unknown>(`/v1/provider/services/${id}/publish`);

  return ProviderServiceSchema.parse(response.data);
};
