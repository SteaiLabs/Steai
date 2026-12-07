import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      tailwindcss: { callees: ["cn", "clsx", "cva"], classRegex: "^(?:class|className)$" }
    },
    rules: {
      // next/link renders the <a>; only flag real invalid hrefs and click-only anchors.
      "jsx-a11y/anchor-is-valid": [
        "error",
        { components: ["Link"], aspects: ["invalidHref", "preferButton"] }
      ]
    }
  }
]);
