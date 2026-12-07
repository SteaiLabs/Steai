"use client";

import { useEffect } from "react";

import { hydrateAuthStore } from "@/lib/auth-store";

export function AuthBootstrap() {
  useEffect(() => {
    hydrateAuthStore();
  }, []);

  return null;
}
