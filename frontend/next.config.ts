import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

import bundleAnalyzer from "@next/bundle-analyzer";
import type { RuleSetRule } from "webpack";

const withBundleAnalyzer = bundleAnalyzer({ enabled: process.env.ANALYZE === "true" });

/** SVGs are imported as React components (`import Logo from "./logo.svg"`). */
const svgrOptions = {
  typescript: true,
  icon: true,
  titleProp: true,
  svgo: true,
  prettier: false
};

const isSvgFileRule = (rule: unknown): rule is RuleSetRule =>
  !!rule &&
  typeof rule === "object" &&
  (rule as RuleSetRule).test instanceof RegExp &&
  ((rule as RuleSetRule).test as RegExp).test(".svg");

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return withBundleAnalyzer({
    // Separate dev and prod output so `next dev` and `next build` can run side by side.
    distDir: isDev ? ".next/dev" : ".next/prod",
    reactCompiler: true,
    htmlLimitedBots: /.*/,
    images: {
      // Any remote image in development; none in production.
      remotePatterns: isDev
        ? [
            { protocol: "http", hostname: "**" },
            { protocol: "https", hostname: "**" }
          ]
        : [],
      dangerouslyAllowLocalIP: isDev
    },
    turbopack: {
      rules: {
        "*.svg": { loaders: [{ loader: "@svgr/webpack", options: svgrOptions }], as: "*.js" }
      }
    },
    webpack(config) {
      const rules = config.module.rules as RuleSetRule[];
      const fileLoaderRule = rules.find(isSvgFileRule);
      if (fileLoaderRule) fileLoaderRule.exclude = /\.svg$/i;
      rules.push({ test: /\.svg$/i, issuer: /\.[jt]sx?$/, use: ["@svgr/webpack"] });
      return config;
    }
  });
}
