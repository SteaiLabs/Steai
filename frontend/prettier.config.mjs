/** @type {import("prettier").Config & import("@ianvs/prettier-plugin-sort-imports").PluginConfig} */
const config = {
  printWidth: 100,
  singleQuote: false,
  trailingComma: "none",
  plugins: ["@ianvs/prettier-plugin-sort-imports", "prettier-plugin-tailwindcss"],
  tailwindStylesheet: "./src/styles/tailwind.css",
  tailwindFunctions: ["cn", "clsx", "cva"],
  importOrderParserPlugins: ["typescript", "jsx"],
  importOrder: [
    "^react$",
    "^next($|/)",
    "^@nextjs($|/)",
    "",
    "^@tanstack/.*",
    "^zustand($|/)",
    "^lucide-react($|/)",
    "<THIRD_PARTY_MODULES>",
    "",
    "^@/config/.*",
    "^@/env($|/)",
    "",
    "^@/assets/.*",
    "^@/styles/.*",
    "^@/lib/.*",
    "",
    "^@/app/.*",
    "",
    "^@/components($|/)",
    "^@/ui($|/)",
    "^@/.*",
    "",
    "^@/tailwind($|/)",
    "^[./]"
  ]
};

export default config;
