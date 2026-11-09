import { z } from "zod";

import { get } from "@/lib/api";
import { AppError, toAppError } from "@/lib/app-error";

import {
  ExplorerListInputSchema,
  ExplorerServicesSchema,
  type ExplorerListInput,
  type ExplorerServices
} from "@/features/explorer/schemas/explorer.schema";

export async function getServices(
  input: ExplorerListInput,
  signal?: AbortSignal
): Promise<ExplorerServices> {
  try {
    const params = ExplorerListInputSchema.parse(input);
    const response = await get<unknown>("/v1/services", { params, signal });
    return ExplorerServicesSchema.parse(response);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new AppError("The service catalog could not be read. Please try again.");
    }
    throw toAppError(error);
  }
}
