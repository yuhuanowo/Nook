import { configDefaults, defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    // unit tests live next to the code; browser tests (Playwright) are in tests/e2e
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".claude/**", ".next*/**"],
  },
});
