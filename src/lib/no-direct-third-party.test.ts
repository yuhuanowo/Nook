import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * docs/DATA.md, rule 3: the browser talks to Nook's server, not to third parties, except where the person's own
 * account there is the point. Code that runs in the browser (src/features, src/engines, and "use client" files
 * elsewhere) may fetch an outside host only from this list; anything else goes through an /api route.
 */
const ALLOWED = [/^https:\/\/(api|accounts|open)\.spotify\.com\//];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe("browser code fetches outside hosts only where the person's own account is the point", () => {
  it("no other fetch to an https:// host", () => {
    const bad: string[] = [];
    for (const f of files("src")) {
      const src = readFileSync(f, "utf8");
      const client = f.startsWith("src/features/") || f.startsWith("src/engines/") || /^["']use client["']/.test(src.trimStart());
      if (!client) continue;
      for (const m of src.matchAll(/fetch\(\s*[`"'](https:\/\/[^`"'$]+)/g)) if (!ALLOWED.some((a) => a.test(m[1]))) bad.push(`${f}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });
});
