"use client";

import { useRef, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { LoaderCircle } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFormContext, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { routes } from "@/config/routes";

import { toAppError } from "@/lib/app-error";

import { PageHeader, StarGlyph } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Textarea
} from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { JsonFormatField } from "@/features/provider/components/json-format-field/json-format-field";
import { previewPrice } from "@/features/provider/helpers/price";
import { slugify } from "@/features/provider/helpers/slugify";
import {
  useCreateProviderService,
  useGatewayInfo,
  useUpdateProviderService
} from "@/features/provider/hooks/use-provider-services";
import {
  providerServiceDefaults,
  ProviderServiceFormSchema,
  toProviderServiceFormValues,
  toProviderServicePayload,
  type ProviderService,
  type ProviderServiceFormValues
} from "@/features/provider/schemas/provider-service.schema";

type Props = { mode: "create" } | { mode: "edit"; service: ProviderService };

export function ProviderServiceForm(props: Props) {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const create = useCreateProviderService();
  const update = useUpdateProviderService();
  const manualSlug = useRef(false);
  const service = props.mode === "edit" ? props.service : undefined;
  const form = useForm<ProviderServiceFormValues>({
    resolver: zodResolver(ProviderServiceFormSchema),
    mode: "onChange",
    defaultValues: service
      ? toProviderServiceFormValues(service)
      : { ...providerServiceDefaults, payoutWallet: user?.walletAddress ?? "" }
  });
  const { isSubmitting, isDirty, errors } = form.formState;
  const submit = form.handleSubmit(async (values) => {
    form.clearErrors("root");
    const clearedFields = (["description", "category"] as const).filter(
      (field) => service?.[field] && !values[field].trim()
    );
    if (clearedFields.length) {
      for (const field of clearedFields) {
        form.setError(
          field,
          {
            type: "server",
            message: "The current API cannot clear a saved value. Enter a replacement or cancel."
          },
          { shouldFocus: true }
        );
      }
      return;
    }
    try {
      const input = toProviderServicePayload(values);
      if (service) {
        const saved = await update.mutateAsync({ id: service.id, input });
        form.reset(toProviderServiceFormValues(saved));
        toast.success("Service saved. Publish the draft when ready.");
      } else {
        await create.mutateAsync(input);
        toast.success("Draft created. Publish it when ready.");
        router.push(routes.dashboard.services);
      }
    } catch (error) {
      const appError = toAppError(error);
      if (appError.status === 409) {
        form.setError("slug", { type: "server", message: appError.message }, { shouldFocus: true });
      } else {
        const fields = ProviderServiceFormSchema.shape;
        for (const detail of appError.details ?? []) {
          if (Object.hasOwn(fields, detail.property)) {
            form.setError(detail.property as keyof ProviderServiceFormValues, {
              type: "server",
              message: detail.message
            });
          }
        }
      }
      form.setError("root", { message: appError.message });
      toast.error(appError.message);
    }
  });

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <Link
        href={routes.dashboard.services}
        className="inline-flex text-sm font-medium text-brand-link underline-offset-4 hover:underline"
      >
        ← Back to services
      </Link>
      <PageHeader
        title={service ? "Edit service" : "New service"}
        description="Saving creates a draft. Publish it when you're ready to accept paid calls."
        className="rounded-2xl border bg-card bg-hero-glow p-6 sm:p-8"
        actions={
          service && (
            <Badge variant={service.status === 1 ? "brand" : "secondary"}>
              {service.status === 1 ? "Active" : service.status === 2 ? "Paused" : "Draft"}
            </Badge>
          )
        }
      />
      {service?.status === 1 && (
        <p
          role="note"
          className="rounded-xl border border-star/40 bg-star-soft p-5 text-sm leading-relaxed text-star-foreground"
        >
          Saving moves this Active service back to Draft and stops paid calls until you publish
          again.
        </p>
      )}
      <Form {...form}>
        <form onSubmit={submit} noValidate className="space-y-6">
          <fieldset disabled={isSubmitting} className="min-w-0 space-y-6 disabled:opacity-70">
            <legend className="sr-only">Service configuration</legend>
            <Card>
              <CardHeader className="border-b">
                <CardTitle>
                  <h2 className="flex items-center gap-3 text-lg tracking-tight">
                    <StarGlyph />
                    Basics
                  </h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-5 sm:grid-cols-2">
                <ServiceInput
                  name="name"
                  label="Name"
                  maxLength={100}
                  placeholder="Mock Image"
                  onValueChange={(value) => {
                    if (!service && !manualSlug.current)
                      form.setValue("slug", slugify(value), {
                        shouldDirty: true,
                        shouldValidate: true
                      });
                  }}
                />
                <ServiceInput
                  name="slug"
                  label="Slug"
                  maxLength={100}
                  placeholder="mock-image"
                  onValueChange={() => {
                    manualSlug.current = true;
                  }}
                />
                <ServiceInput
                  name="category"
                  label="Category (optional)"
                  maxLength={50}
                  list="service-categories"
                  placeholder="image"
                />
                <datalist id="service-categories">
                  {["image", "video", "llm", "search", "test"].map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Description (optional)</FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          maxLength={10000}
                          placeholder="What does your API do?"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="border-b">
                <CardTitle>
                  <h2 className="flex items-center gap-3 text-lg tracking-tight">
                    <StarGlyph />
                    Endpoint
                  </h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-5 sm:grid-cols-2">
                <ServiceInput
                  name="endpointUrl"
                  label="Endpoint URL"
                  type="url"
                  maxLength={2048}
                  placeholder="https://api.example.com/image"
                />
                <ServiceInput
                  name="timeoutMs"
                  label="Timeout (ms)"
                  inputMode="numeric"
                  description="1–120000 ms."
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="border-b">
                <CardTitle>
                  <h2 className="flex items-center gap-3 text-lg tracking-tight">
                    <StarGlyph />
                    Pricing & payout
                  </h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <ServiceInput
                  name="price"
                  label="Provider price (USDC)"
                  inputMode="decimal"
                  maxLength={32}
                />
                <PricePreview />
                <ServiceInput
                  name="payoutWallet"
                  label="Payout wallet"
                  placeholder="G…"
                  autoComplete="off"
                  description="Must have a USDC trustline."
                />
                <div className="flex flex-wrap items-center gap-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!user?.walletAddress}
                    onClick={() =>
                      form.setValue("payoutWallet", user?.walletAddress ?? "", {
                        shouldDirty: true,
                        shouldValidate: true
                      })
                    }
                  >
                    Use my wallet
                  </Button>
                  <Link
                    href={routes.dashboard.wallet}
                    className="text-sm font-medium text-brand-link underline-offset-4 hover:underline"
                  >
                    Check my wallet
                  </Link>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="border-b">
                <CardTitle>
                  <h2 className="flex items-center gap-3 text-lg tracking-tight">
                    <StarGlyph />
                    Request / response format
                  </h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-2">
                <JsonFormatField name="inputFormat" label="Input format (JSON)" />
                <JsonFormatField name="outputFormat" label="Output format (JSON)" />
              </CardContent>
            </Card>
          </fieldset>
          {errors.root?.message && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
            >
              {errors.root.message}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3 rounded-2xl border bg-card p-4 sm:p-5">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => router.push(routes.dashboard.services)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="star"
              disabled={isSubmitting || (props.mode === "edit" && !isDirty)}
            >
              {isSubmitting && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
              {service ? "Save draft" : "Create draft"}
            </Button>
          </div>
        </form>
      </Form>
    </section>
  );
}

type InputProps = Omit<ComponentProps<typeof Input>, "name" | "onChange"> & {
  name: keyof ProviderServiceFormValues;
  label: string;
  description?: string;
  onValueChange?: (value: string) => void;
};

function ServiceInput({ name, label, description, onValueChange, ...inputProps }: InputProps) {
  const { control } = useFormContext<ProviderServiceFormValues>();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              {...inputProps}
              {...field}
              onChange={(event) => {
                field.onChange(event);
                onValueChange?.(event.target.value);
              }}
            />
          </FormControl>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function PricePreview() {
  const { control } = useFormContext<ProviderServiceFormValues>();
  const price = useWatch({ control, name: "price" });
  const gateway = useGatewayInfo();
  if (gateway.isPending)
    return <p className="text-sm text-muted-foreground">Loading platform fee…</p>;
  if (gateway.isError)
    return (
      <div className="text-sm text-destructive">
        Fee preview unavailable.{" "}
        <Button type="button" variant="link" onClick={() => void gateway.refetch()}>
          Retry
        </Button>
      </div>
    );
  const preview = previewPrice(price.trim(), gateway.data.platformFeeBps);
  return (
    <div
      aria-live="polite"
      className="rounded-xl border border-lavender/40 bg-secondary/50 p-5 text-sm leading-relaxed break-words tabular-nums"
    >
      {preview ? (
        <p>
          Agent pays <strong className="font-semibold text-brand-link">{preview.total} USDC</strong>{" "}
          = {preview.price} + {preview.fee} fee ({gateway.data.platformFeeBps / 100}%)
        </p>
      ) : (
        <p>Enter a valid price to preview the total.</p>
      )}
      {gateway.data.status === "unavailable" && (
        <p className="mt-1 text-destructive">Gateway payments are currently unavailable.</p>
      )}
    </div>
  );
}
