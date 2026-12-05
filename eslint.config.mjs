import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Production build used by the PWA browser test (playwright.pwa.config.ts).
    ".next-pwa/**",
    // Design reference bundle — prototypes, not production code.
    "design_handoff_farm_share_ledger/**",
  ]),
]);

export default eslintConfig;
