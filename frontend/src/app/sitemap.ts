import type { MetadataRoute } from "next";

import { routes } from "@/config/routes";
import { env } from "@/env";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    routes.home,
    routes.services,
    routes.agentsGuide,
    routes.providersGuide,
    routes.architecture
  ].map((path) => ({
    url: new URL(path, env.NEXT_PUBLIC_SITE_URL).href,
    changeFrequency: "weekly",
    priority: path === routes.home ? 1 : 0.8
  }));
}
