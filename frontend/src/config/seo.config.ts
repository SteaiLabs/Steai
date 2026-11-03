import type { Metadata } from "next";

import { siteConfig } from "@/config/site.config";

export const seoConfig: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: { default: siteConfig.name, template: `%s | ${siteConfig.name}` },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  openGraph: {
    type: "website",
    title: siteConfig.name,
    description: siteConfig.description,
    url: siteConfig.url,
    siteName: siteConfig.name,
    ...(siteConfig.ogImage
      ? { images: [{ url: siteConfig.ogImage, width: 1200, height: 630, alt: siteConfig.name }] }
      : {})
  },
  twitter: {
    card: siteConfig.ogImage ? "summary_large_image" : "summary",
    ...(siteConfig.social?.twitter
      ? { site: siteConfig.social.twitter, creator: siteConfig.social.twitter }
      : {}),
    ...(siteConfig.ogImage ? { images: [siteConfig.ogImage] } : {})
  }
};
