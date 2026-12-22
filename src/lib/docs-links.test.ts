import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

// The repo's Markdown links to its own files (docs/, LICENSE, the _zhtw twins). CONTRIBUTING.md pointed at
// docs/README.md and docs/development.md, neither of which existed; every relative link must lead somewhere.
const SKIP = new Set(["node_modules", ".next", ".git", ".claude", "test-results", "playwright-report"]);
function markdown(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    if (SKIP.has(f) || f.startsWith(".next")) return [];
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return markdown(p);
    return f.endsWith(".md") ? [p] : [];
  });
}

describe("Markdown links inside the repo", () => {
  it("every relative link points at a file that exists", () => {
    const broken: string[] = [];
    for (const file of markdown(".")) {
      for (const [, target] of readFileSync(file, "utf8").matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https?:|mailto:|#)/.test(target)) continue;
        const path = normalize(join(dirname(file), decodeURI(target.split("#")[0])));
        if (!existsSync(path)) broken.push(`${file} → ${target}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
