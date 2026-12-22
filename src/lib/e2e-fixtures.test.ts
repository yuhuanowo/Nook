import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// tests/e2e/fixtures.ts closes the contexts a test opens; a spec that imports `test` straight from Playwright skips that
describe("browser tests", () => {
  it("take `test` from tests/e2e/fixtures.ts", () => {
    const dir = join(process.cwd(), "tests/e2e");
    const direct = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && f !== "fixtures.ts")
      .filter((f) => /from\s+["']@playwright\/test["']/.test(readFileSync(join(dir, f), "utf8")));
    expect(direct).toEqual([]);
  });
});
