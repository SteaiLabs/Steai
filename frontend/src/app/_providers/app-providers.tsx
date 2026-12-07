"use client";

import { AuthBootstrap } from "@/app/_providers/auth-bootstrap";
import { QueryProvider } from "@/app/_providers/query-provider";
import { ThemeProvider } from "@/app/_providers/theme-provider";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <AuthBootstrap />
        {children}
      </QueryProvider>
    </ThemeProvider>
  );
}
