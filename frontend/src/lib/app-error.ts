import axios from "axios";

type AppErrorDetail = { property: string; code: string; message: string };

const isErrorDetail = (value: unknown): value is AppErrorDetail =>
  typeof value === "object" &&
  value !== null &&
  "property" in value &&
  typeof value.property === "string" &&
  "code" in value &&
  typeof value.code === "string" &&
  "message" in value &&
  typeof value.message === "string";

export class AppError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: AppErrorDetail[]
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const toAppError = (error: unknown): AppError => {
  if (error instanceof AppError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const message =
      typeof error.response?.data === "object" &&
      error.response?.data !== null &&
      "message" in error.response.data &&
      typeof error.response.data.message === "string"
        ? error.response.data.message
        : error.message;

    const rawDetails: unknown = error.response?.data?.details;
    const details = Array.isArray(rawDetails) ? rawDetails.filter(isErrorDetail) : undefined;

    return new AppError(
      message || "An unexpected error occurred.",
      error.response?.status,
      details
    );
  }

  if (error instanceof Error) {
    return new AppError(error.message);
  }

  return new AppError("An unexpected error occurred.");
};
