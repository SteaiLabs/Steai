"use client";

import { useState } from "react";

import { Check, Copy, LoaderCircle, ShieldCheck } from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from "@/components/ui";
import {
  useCreateProviderDomain,
  useProviderDomains,
  useVerifyProviderDomain
} from "@/features/provider/hooks/use-provider-services";

export function ProviderDomainsCard() {
  const [host, setHost] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data, isPending, isError } = useProviderDomains();
  const createMutation = useCreateProviderDomain();
  const verifyMutation = useVerifyProviderDomain();

  const handleCreate = async () => {
    if (!host.trim()) {
      setError("Enter a hostname, such as localhost:4100.");
      return;
    }

    try {
      await createMutation.mutateAsync(host.trim());
      setHost("");
      setError(null);
    } catch {
      setError("The domain could not be added. Check the hostname and try again.");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <ShieldCheck className="size-5" aria-hidden="true" />
          Verify a provider domain
        </CardTitle>
        <CardDescription>
          Add the host that serves your endpoint, then publish the verification file before clicking
          Verify.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={host}
            onChange={(event) => setHost(event.target.value)}
            placeholder="api.example.com"
            aria-label="Provider hostname"
          />
          <Button onClick={handleCreate} disabled={createMutation.isPending}>
            {createMutation.isPending && (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            )}
            Add domain
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {isPending && <p className="text-sm text-muted-foreground">Loading domains...</p>}
        {isError && <p className="text-sm text-destructive">Unable to load your domains.</p>}
        <div className="space-y-3">
          {data?.data.map((domain) => {
            const isVerified = domain.status === 1;
            return (
              <div key={domain.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm">{domain.host}</span>
                  <span
                    className={
                      isVerified
                        ? "text-sm text-emerald-700 dark:text-emerald-300"
                        : "text-sm text-muted-foreground"
                    }
                  >
                    {isVerified ? "Verified" : domain.status === 2 ? "Failed" : "Pending"}
                  </span>
                </div>
                {!isVerified && (
                  <div className="mt-3 space-y-2 text-xs text-muted-foreground">
                    <p>
                      Serve this content at{" "}
                      <code className="rounded bg-muted px-1">{domain.verificationUrl}</code>
                    </p>
                    <div className="flex items-center gap-2 rounded bg-muted p-2 font-mono">
                      <code className="min-w-0 flex-1 break-all">{domain.verificationContent}</code>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Copy verification content"
                        onClick={() =>
                          void navigator.clipboard.writeText(domain.verificationContent)
                        }
                      >
                        <Copy className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    {domain.lastError && <p className="text-destructive">{domain.lastError}</p>}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => verifyMutation.mutate(domain.id)}
                      disabled={verifyMutation.isPending}
                    >
                      {verifyMutation.isPending ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="size-4" aria-hidden="true" />
                      )}
                      Verify now
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
