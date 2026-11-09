import { z } from "zod";

import { get } from "@/lib/api";
import { AppError, toAppError } from "@/lib/app-error";

import {
  ExplorerCategoriesSchema,
  type ExplorerCategories
} from "@/features/explorer/schemas/explorer.schema";

export async function getCategories(signal?: AbortSignal): Promise<ExplorerCategories> {
  try {
    const response = await get<unknown>("/v1/catalog/categories", { signal });
    return ExplorerCategoriesSchema.parse(response);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new AppError("The categories could not be read. Please try again.");
    }
    throw toAppError(error);
  }
}
