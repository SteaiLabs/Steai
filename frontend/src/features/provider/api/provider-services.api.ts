import { api, get, post } from "@/lib/api";

import {
  ProviderServicePayloadSchema,
  ProviderServiceSchema,
  ProviderServicesResponseSchema,
  UpdateProviderServiceSchema,
  type ProviderService,
  type ProviderServicePayload,
  type ProviderServicesResponse,
  type UpdateProviderService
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

export const getProviderService = async (
  id: string,
  signal?: AbortSignal
): Promise<ProviderService> => {
  return ProviderServiceSchema.parse(
    await get<unknown>("/v1/provider/services/" + encodeURIComponent(id), { signal })
  );
};

export const deleteProviderService = async (id: string): Promise<void> => {
  await api.delete<void>("/v1/provider/services/" + encodeURIComponent(id));
};

export const createProviderService = async (
  input: ProviderServicePayload
): Promise<ProviderService> => {
  const payload = ProviderServicePayloadSchema.parse(input);
  return ProviderServiceSchema.parse(
    await post<unknown, ProviderServicePayload>("/v1/provider/services", payload)
  );
};

export const updateProviderService = async (
  id: string,
  input: UpdateProviderService
): Promise<ProviderService> => {
  const payload = UpdateProviderServiceSchema.parse(input);
  const response = await api.patch<unknown>(
    "/v1/provider/services/" + encodeURIComponent(id),
    payload
  );
  return ProviderServiceSchema.parse(response.data);
};

export const publishProviderService = async (id: string): Promise<ProviderService> => {
  const response = await api.post<unknown>(
    "/v1/provider/services/" + encodeURIComponent(id) + "/publish"
  );
  return ProviderServiceSchema.parse(response.data);
};
