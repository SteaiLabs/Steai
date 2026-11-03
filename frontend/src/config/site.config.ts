import type { SiteConfig } from "@/types/site-config.types";
import { env } from "@/env";

export const siteConfig: SiteConfig = {
  name: "STEAI",
  description:
    "Stellar AI Service Gateway: AI agents discover and pay per request in USDC via x402.",
  url: env.NEXT_PUBLIC_SITE_URL,
  author: "STEAI",
  locale: "en",
  themeColor: "#ffffff",
  keywords: ["Stellar", "AI", "USDC", "x402", "API", "Testnet"]
};
