import type { SiteConfig } from "@/config/site-config.types";
import { env } from "@/env";

export const siteConfig: SiteConfig = {
  name: "Steai",
  tagline: "One wallet, every AI service",
  description:
    "Stellar AI Service Gateway: AI agents discover and pay per request in USDC via x402.",
  url: env.NEXT_PUBLIC_SITE_URL,
  author: "Steai",
  locale: "en",
  ogImage: "/opengraph-image",
  keywords: ["Stellar", "AI", "USDC", "x402", "API", "Testnet"]
};
