import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** every route.ts under src/app/api */
function routes(dir = path.join(process.cwd(), "src/app/api")): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? routes(p) : f === "route.ts" ? [p] : [];
  });
}

describe("API routes", () => {
  // With cacheComponents, a GET that touches neither the request nor connection() can be answered
  // at BUILD time. One that reads process.env then serves the build machine's settings forever
  // (it happened: "sign-in not open", "companion not enabled", empty settings on the live site).
  it("a GET that reads the environment is worked out per request", () => {
    const bad = routes().filter((p) => {
      const src = readFileSync(p, "utf8");
      const get = /export (async )?function GET\(([^)]*)\)\s*\{([\s\S]*?)\n\}/.exec(src);
      if (!get) return false;
      const usesRequest = get[2].trim().length > 0 && !get[2].trim().startsWith("_");
      // NODE_ENV is fixed at build on purpose; anything else is a setting of the running server
      const readsEnv = /process\.env(?!\.NODE_ENV\b)/.test(src);
      return readsEnv && !usesRequest && !/await connection\(\)/.test(get[3]);
    });
    expect(bad.map((p) => path.relative(process.cwd(), p))).toEqual([]);
  });
});
