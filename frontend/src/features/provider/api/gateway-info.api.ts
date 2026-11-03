import { get } from "@/lib/api";

import { GatewayInfoSchema } from "@/features/provider/schemas/gateway-info.schema";

export const getGatewayInfo = async (signal?: AbortSignal) =>
  GatewayInfoSchema.parse(await get<unknown>("/v1/gateway/info", { signal }));
