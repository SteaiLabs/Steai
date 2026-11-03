"use client";

import { LoaderCircle } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { toAppError } from "@/lib/app-error";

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
import { copyText } from "@/features/provider/helpers/copy-text";
import {
  useCreateProviderDomain,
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
    <Card id="domains">
      <CardHeader>
        <CardTitle>Verify a provider domain</CardTitle>
        <CardDescription>
          Add the exact endpoint hostname (including port), serve the verification file, then verify
          before creating a service.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Form {...form}>
          <form
            onSubmit={submit}
            noValidate
            className="flex flex-col items-start gap-3 sm:flex-row"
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
                      placeholder="api.example.com or localhost:4100"
                      disabled={form.formState.isSubmitting}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="sm:mt-7" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              )}
              Add domain
            </Button>
          </form>
        </Form>
        {query.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading domains…
          </p>
        )}
        {query.isError && (
          <div role="alert" className="text-sm text-destructive">
            {toAppError(query.error).message}{" "}
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {query.isSuccess && query.data.data.length === 0 && (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No domains yet. Add the host that serves your API.
          </p>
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
  const pending = verify.isPending && verify.variables === domain.id;
  const verified = domain.status === 1;
  return (
    <article className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-sm break-all">{domain.host}</h3>
        <Badge variant={verified ? "default" : "secondary"}>
          {verified ? "Verified" : domain.status === 2 ? "Failed" : "Pending"}
        </Badge>
      </div>
      {!verified && (
        <>
          <p className="text-xs text-muted-foreground">
            Serve this content at <code className="break-all">{domain.verificationUrl}</code>
          </p>
          <div className="flex flex-wrap items-center gap-2 rounded bg-muted p-2">
            <code className="min-w-0 flex-1 text-xs break-all">{domain.verificationContent}</code>
            <Button
              size="sm"
              variant="outline"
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
              disabled={pending}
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
    </article>
  );
}
