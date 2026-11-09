import { z } from "zod";

import { get } from "@/lib/api";
import { AppError, toAppError } from "@/lib/app-error";

import {
  ExplorerServiceSchema,
  type ExplorerService
} from "@/features/explorer/schemas/explorer.schema";

export async function getService(slug: string, signal?: AbortSignal): Promise<ExplorerService> {
  try {
    const response = await get<unknown>(`/v1/services/${encodeURIComponent(slug)}`, { signal });
    return ExplorerServiceSchema.parse(response);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new AppError("The service details could not be read. Please try again.");
    }
    throw toAppError(error);
  }
}
