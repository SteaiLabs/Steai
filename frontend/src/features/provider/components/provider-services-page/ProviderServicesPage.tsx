"use client";

import { useState, type FormEvent } from "react";

import { Check, ExternalLink, LoaderCircle, Plus, Rocket } from "lucide-react";

import { cn } from "@/lib/utils";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from "@/components/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { ProviderDomainsCard } from "@/features/provider/components/provider-domains-card/ProviderDomainsCard";
import {
  useCreateProviderService,
  useProviderServices,
  usePublishProviderService
} from "@/features/provider/hooks/use-provider-services";
import {
  CreateProviderServiceSchema,
  type CreateProviderService
} from "@/features/provider/schemas/provider-service.schema";

const defaultValues: CreateProviderService = {
  name: "",
  slug: "",
  endpointUrl: "",
  price: "0.01",
  payoutWallet: ""
};

const statusLabels: Record<number, string> = {
  0: "Draft",
  1: "Active",
  2: "Paused"
};

export function ProviderServicesPage() {
  const { data: currentUser } = useCurrentUser();
  const [values, setValues] = useState(defaultValues);
  const [formError, setFormError] = useState<string | null>(null);
  const { data, isPending, isError } = useProviderServices();
  const createMutation = useCreateProviderService();
  const publishMutation = usePublishProviderService();

  const updateValue = (field: keyof CreateProviderService, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = CreateProviderServiceSchema.safeParse({
      ...values,
      payoutWallet: values.payoutWallet || currentUser?.walletAddress || ""
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Please review the form.");
      return;
    }

    try {
      await createMutation.mutateAsync(parsed.data);
      setValues({
        ...defaultValues,
        payoutWallet: currentUser?.walletAddress ?? ""
      });
      setFormError(null);
    } catch {
      setFormError("The service could not be created. Check your domain and wallet.");
    }
  };

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium text-primary">Provider portal</p>
        <h1 className="text-3xl font-semibold tracking-tight">Services</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Register a paid endpoint, verify its domain, and publish it to the service catalog.
        </p>
      </div>

      <ProviderDomainsCard />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <Plus className="size-5" aria-hidden="true" />
              Add a service
            </CardTitle>
            <CardDescription>
              Prices use USDC units. The endpoint must belong to a verified provider domain.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleSubmit}>
              <Field
                label="Name"
                value={values.name}
                onChange={(value) => updateValue("name", value)}
                placeholder="Text summarizer"
              />
              <Field
                label="Slug"
                value={values.slug}
                onChange={(value) => updateValue("slug", value)}
                placeholder="text-summarizer"
              />
              <Field
                label="Endpoint URL"
                value={values.endpointUrl}
                onChange={(value) => updateValue("endpointUrl", value)}
                placeholder="https://api.example.com/summarize"
                type="url"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Price (USDC)"
                  value={values.price}
                  onChange={(value) => updateValue("price", value)}
                  placeholder="0.01"
                />
                <Field
                  label="Payout wallet"
                  value={values.payoutWallet || currentUser?.walletAddress || ""}
                  onChange={(value) => updateValue("payoutWallet", value)}
                  placeholder="G..."
                />
              </div>
              {formError && <p className="text-sm text-destructive">{formError}</p>}
              <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                {createMutation.isPending && (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                )}
                Create draft
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Your catalog entries</CardTitle>
            <CardDescription>
              Publish only after your domain verification and endpoint checks pass.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isPending && (
              <p className="py-8 text-center text-sm text-muted-foreground">Loading services...</p>
            )}
            {isError && (
              <p className="py-8 text-center text-sm text-destructive">
                Unable to load your services.
              </p>
            )}
            {!isPending && !isError && !data?.data.length && (
              <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                No services yet. Create your first draft on the left.
              </p>
            )}
            <div className="space-y-3">
              {data?.data.map((service) => (
                <article key={service.id} className="rounded-xl border bg-card/60 p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{service.name}</h3>
                      <p className="font-mono text-xs text-muted-foreground">/{service.slug}</p>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-medium",
                        service.status === 1
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {statusLabels[service.status] ?? "Unknown"}
                    </span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-muted-foreground">Price</dt>
                      <dd className="font-medium">{service.totalPrice} USDC total</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Endpoint</dt>
                      <dd className="truncate font-mono text-xs">{service.endpointUrl}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Updated</dt>
                      <dd>{new Date(service.updatedAt).toLocaleDateString()}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {service.status === 0 && (
                      <Button
                        size="sm"
                        onClick={() => publishMutation.mutate(service.id)}
                        disabled={publishMutation.isPending}
                      >
                        {publishMutation.isPending ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Rocket className="size-4" aria-hidden="true" />
                        )}
                        Publish
                      </Button>
                    )}
                    {service.status === 1 && (
                      <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300">
                        <Check className="size-4" aria-hidden="true" /> Listed in catalog
                      </span>
                    )}
                    {service.callUrl && (
                      <a
                        className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                        href={service.callUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Call URL <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

type FieldProps = {
  label: string;
  value: string;
  placeholder: string;
  type?: string;
  onChange: (value: string) => void;
};

function Field({ label, value, placeholder, type = "text", onChange }: FieldProps) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      <span>{label}</span>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
