import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // a leading underscore marks a name that is unused on purpose (a destructured field dropped, a callback's argument)
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none", destructuredArrayIgnorePattern: "^_" }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // agent worktrees (parallel work in progress)
    ".claude/**",
    // browser-test output (traces carry minified page scripts; prettier skips these too)
    "test-results/**",
    "playwright-report/**",
    "blob-report/**",
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-*/**", // NEXT_DIST_DIR builds
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
