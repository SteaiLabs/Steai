"use client";

import { LoaderCircle } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { toAppError } from "@/lib/app-error";

import { StarGlyph } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input
} from "@/ui";
import { ConfirmDeleteDialog } from "@/features/provider/components/confirm-delete-dialog/confirm-delete-dialog";
import { copyText } from "@/features/provider/helpers/copy-text";
import {
  useCreateProviderDomain,
  useDeleteProviderDomain,
  useProviderDomains,
  useVerifyProviderDomain
} from "@/features/provider/hooks/use-provider-services";
import {
  ProviderDomainFormSchema,
  type ProviderDomain,
  type ProviderDomainFormValues
} from "@/features/provider/schemas/provider-domain.schema";

export function ProviderDomainsCard() {
  const query = useProviderDomains();
  const create = useCreateProviderDomain();
  const form = useForm<ProviderDomainFormValues>({
    resolver: zodResolver(ProviderDomainFormSchema),
    defaultValues: { host: "" }
  });
  const submit = form.handleSubmit(async ({ host }) => {
    try {
      await create.mutateAsync(host);
      form.reset({ host: "" });
      toast.success("Domain added. Serve the verification file, then verify.");
    } catch (error) {
      const message = toAppError(error).message;
      form.setError("host", { type: "server", message });
      toast.error(message);
    }
  });
  return (
    <Card id="domains" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-3 text-lg tracking-tight">
            <StarGlyph />
            Verify a provider domain
          </h2>
        </CardTitle>
        <CardDescription>
          Add your API hostname, serve the verification file, then verify.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Form {...form}>
          <form
            onSubmit={submit}
            noValidate
            className="flex flex-col items-start gap-4 rounded-xl border bg-secondary/30 p-4 sm:flex-row sm:p-5"
          >
            <FormField
              control={form.control}
              name="host"
              render={({ field }) => (
                <FormItem className="w-full flex-1">
                  <FormLabel>Provider hostname</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="api.example.com"
                      disabled={form.formState.isSubmitting}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button
              type="submit"
              className="w-full sm:mt-7 sm:w-auto"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting && (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              )}
              Add domain
            </Button>
          </form>
        </Form>
        {query.isPending && (
          <p
            role="status"
            className="rounded-xl bg-muted/50 p-6 text-center text-sm text-muted-foreground"
          >
            Loading domains…
          </p>
        )}
        {query.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
          >
            {toAppError(query.error).message}{" "}
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {query.isSuccess && query.data.data.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-hero-glow px-4 py-8 text-center">
            <StarGlyph className="size-6" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              No domains yet. Add the host that serves your API.
            </p>
          </div>
        )}
        {query.data?.data.map((domain) => (
          <DomainRow key={domain.id} domain={domain} />
        ))}
      </CardContent>
    </Card>
  );
}

function DomainRow({ domain }: { domain: ProviderDomain }) {
  const verify = useVerifyProviderDomain();
  const remove = useDeleteProviderDomain();
  const pending = verify.isPending && verify.variables === domain.id;
  const verified = domain.status === 1;
  return (
    <article className="space-y-4 rounded-xl border p-4 transition-colors hover:border-lavender/70 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-mono text-sm font-medium break-all">{domain.host}</h3>
        <Badge variant={verified ? "brand" : "secondary"}>
          {verified ? "Verified" : domain.status === 2 ? "Failed" : "Pending"}
        </Badge>
      </div>
      {!verified && (
        <>
          <p className="border-t pt-4 text-xs leading-relaxed text-muted-foreground">
            Serve this content at{" "}
            <code className="break-all text-brand-link">{domain.verificationUrl}</code>
          </p>
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-deep p-4 text-primary-foreground">
            <code className="min-w-0 flex-1 text-xs leading-relaxed break-all">
              {domain.verificationContent}
            </code>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void copyText(domain.verificationContent, "Verification content")}
            >
              Copy content
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void copyText(domain.verificationUrl, "Verification URL")}
          >
            Copy verification URL
          </Button>
          {(verify.isError || domain.lastError) && (
            <p role="alert" className="text-sm text-destructive">
              {verify.isError ? toAppError(verify.error).message : domain.lastError}
            </p>
          )}
          <div>
            <Button
              size="sm"
              variant="star"
              disabled={pending || remove.isPending}
              onClick={() =>
                verify.mutate(domain.id, {
                  onSuccess: () => toast.success("Domain verified."),
                  onError: (error) => toast.error(toAppError(error).message)
                })
              }
            >
              {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}Verify
              now
            </Button>
          </div>
        </>
      )}
      <ConfirmDeleteDialog
        target={domain.host}
        description="To use this domain again, you’ll need to add it and verify ownership again."
        successMessage="Domain deleted."
        disabled={pending}
        pending={remove.isPending}
        onConfirm={() => remove.mutateAsync(domain.id)}
      />
    </article>
  );
}
