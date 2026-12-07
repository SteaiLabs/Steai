import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";

import { GoogleAnalytics } from "@next/third-parties/google";

import { seoConfig } from "@/config/seo.config";
import { siteConfig } from "@/config/site.config";
import { env } from "@/env";

import { AppProviders } from "@/app/_providers/app-providers";

import { Toaster } from "@/ui";

import "@/tailwind";

const inter = Inter({
  variable: "--font-inter",
  display: "swap",
  subsets: ["latin"]
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"]
});

export const metadata: Metadata = seoConfig;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0F0D2A" }
  ]
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang={siteConfig.locale} suppressHydrationWarning>
      <body
        className={`${inter.variable} ${geistMono.variable} flex min-h-screen w-full flex-col font-sans antialiased`}
      >
        <AppProviders>
          {children}
          <Toaster richColors />
        </AppProviders>

        {env.NEXT_PUBLIC_GA_ID && <GoogleAnalytics gaId={env.NEXT_PUBLIC_GA_ID} />}
      </body>
    </html>
  );
}
