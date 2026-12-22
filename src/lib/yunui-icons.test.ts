import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// public/yunui-icons is a copy of the YunUI package's icons (`pnpm yunui:icons`); after a YunUI update it went
// stale unnoticed and the site served old, oversized logos. Same files, same bytes.
const list = (dir: string) =>
  readdirSync(dir)
    .filter((f) => !f.startsWith("."))
    .sort();
const hash = (f: string) => createHash("sha1").update(readFileSync(f)).digest("hex");

describe("public/yunui-icons", () => {
  for (const cat of ["models", "providers"]) {
    it(`${cat}: the same as the YunUI package (run pnpm yunui:icons)`, () => {
      const src = join("node_modules/@yuhuanowo/yunui/icons", cat);
      const out = join("public/yunui-icons", cat);
      expect(list(out)).toEqual(list(src));
      const stale = list(src).filter((f) => hash(join(src, f)) !== hash(join(out, f)));
      expect(stale).toEqual([]);
    });
  }
});
