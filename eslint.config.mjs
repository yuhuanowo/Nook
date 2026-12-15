import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // the embedded YunUI has its own lint and tests (vendor/yunui)
    "vendor/**",
    // agent worktrees (parallel work in progress)
    ".claude/**",
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-*/**", // NEXT_DIST_DIR builds
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
