import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";

import { OffsetPaginationSchema } from "@/schemas/common.schema";

export const ProviderServiceSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  category: z.string(),
  inputFormat: z.record(z.string(), z.unknown()),
  outputFormat: z.record(z.string(), z.unknown()),
  endpointUrl: z.string().url(),
  price: z.string(),
  fee: z.string(),
  totalPrice: z.string(),
  payoutWallet: z.string().min(1),
  timeoutMs: z.number().int(),
  status: z.number().int(),
  callUrl: z.string().url().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const ProviderServicesResponseSchema = z.object({
  data: z.array(ProviderServiceSchema),
  pagination: OffsetPaginationSchema
});

export type ProviderService = z.infer<typeof ProviderServiceSchema>;
export type ProviderServicesResponse = z.infer<typeof ProviderServicesResponseSchema>;

const JsonObjectSchema = z.record(z.string(), z.unknown());

export const JsonFormatTextSchema = z.string().superRefine((value, ctx) => {
  if (!value.trim()) return;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!JsonObjectSchema.safeParse(parsed).success) {
      ctx.addIssue({
        code: "custom",
        message: "Use a JSON object, not an array, null, or primitive."
      });
    }
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid JSON. Check quotes, commas, and brackets." });
  }
});

const PriceSchema = z
  .string()
  .trim()
  .min(1, "Price is required")
  .max(32)
  .regex(/^\d+(\.\d{1,7})?$/, "Use a decimal amount with up to 7 decimal places")
  .refine((value) => /[1-9]/.test(value), "Price must be greater than zero");

export const ProviderServicePayloadSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  slug: z
    .string()
    .trim()
    .min(1, "Slug is required")
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
  description: z.string().min(1).max(10000).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  endpointUrl: z
    .string()
    .trim()
    .max(2048)
    .url("Enter a valid endpoint URL")
    .refine((value) => /^https?:\/\//i.test(value), "Use an HTTP or HTTPS endpoint"),
  price: PriceSchema,
  payoutWallet: z
    .string()
    .trim()
    .refine((value) => StrKey.isValidEd25519PublicKey(value), "Enter a valid Stellar G-address"),
  timeoutMs: z.number().int().min(1).max(120000).optional(),
  inputFormat: JsonObjectSchema.optional(),
  outputFormat: JsonObjectSchema.optional()
});

export const UpdateProviderServiceSchema = ProviderServicePayloadSchema.partial();
export type ProviderServicePayload = z.infer<typeof ProviderServicePayloadSchema>;
export type UpdateProviderService = z.infer<typeof UpdateProviderServiceSchema>;

export const ProviderServiceFormSchema = ProviderServicePayloadSchema.extend({
  description: z.string().max(10000),
  category: z.string().trim().max(50),
  timeoutMs: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number of milliseconds")
    .refine(
      (value) => Number(value) >= 1 && Number(value) <= 120000,
      "Timeout must be 1–120000 ms"
    ),
  inputFormat: JsonFormatTextSchema,
  outputFormat: JsonFormatTextSchema
});
export type ProviderServiceFormValues = z.infer<typeof ProviderServiceFormSchema>;

export const providerServiceDefaults: ProviderServiceFormValues = {
  name: "",
  slug: "",
  description: "",
  category: "",
  endpointUrl: "",
  price: "0.01",
  payoutWallet: "",
  timeoutMs: "30000",
  inputFormat: "{}",
  outputFormat: "{}"
};

export function toProviderServicePayload(
  values: ProviderServiceFormValues
): ProviderServicePayload {
  const valid = ProviderServiceFormSchema.parse(values);
  return ProviderServicePayloadSchema.parse({
    ...valid,
    description: valid.description.trim() ? valid.description : undefined,
    category: valid.category.trim() || undefined,
    timeoutMs: Number(valid.timeoutMs),
    inputFormat: JSON.parse(valid.inputFormat.trim() || "{}"),
    outputFormat: JSON.parse(valid.outputFormat.trim() || "{}")
  });
}

export function toProviderServiceFormValues(service: ProviderService): ProviderServiceFormValues {
  return {
    name: service.name,
    slug: service.slug,
    description: service.description,
    category: service.category,
    endpointUrl: service.endpointUrl,
    price: service.price,
    payoutWallet: service.payoutWallet,
    timeoutMs: String(service.timeoutMs),
    inputFormat: JSON.stringify(service.inputFormat, null, 2),
    outputFormat: JSON.stringify(service.outputFormat, null, 2)
  };
}
