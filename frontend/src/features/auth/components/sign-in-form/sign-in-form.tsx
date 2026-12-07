"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { routes } from "@/config/routes";

import { AppError } from "@/lib/app-error";
import { useAuthStore } from "@/lib/auth-store";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { WalletSignInButton } from "@/features/auth/components/wallet-sign-in-button/wallet-sign-in-button";
import { useWalletSignIn } from "@/features/auth/hooks/use-wallet-sign-in";

export function SignInForm() {
  const router = useRouter();
  const { isPending, mutateAsync: signInWithWallet } = useWalletSignIn();
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);
  const signInInFlightRef = useRef(false);

  useEffect(() => {
    if (hasHydrated && session?.accessToken) {
      router.replace(routes.dashboard.services);
    }
  }, [hasHydrated, router, session?.accessToken]);

  const onWalletSignIn = async (): Promise<void> => {
    if (signInInFlightRef.current) {
      return;
    }

    signInInFlightRef.current = true;
    try {
      await signInWithWallet();
      toast.success("Signed in successfully.");
    } catch (error) {
      const appError = error instanceof AppError ? error : new AppError("Wallet sign-in failed.");
      toast.error(appError.message);
    } finally {
      signInInFlightRef.current = false;
    }
  };

  return (
    <Card className="w-full gap-8 border-0 bg-transparent shadow-none">
      <CardHeader className="space-y-2">
        <CardTitle role="heading" aria-level={1} className="text-3xl tracking-tight">
          Sign In
        </CardTitle>
        <CardDescription className="leading-relaxed">
          Connect your Stellar wallet to access the dashboard.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <WalletSignInButton disabled={isPending} onClick={onWalletSignIn} />
      </CardContent>
    </Card>
  );
}
