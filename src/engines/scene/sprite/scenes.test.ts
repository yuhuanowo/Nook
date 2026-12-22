import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SCENE_IDS } from "../../../lib/agent/protocol";
import { SPRITE_SCENES } from "./scenes";

const pub = (src: string) => join(process.cwd(), "public", src);

/** PNG width/height straight from the IHDR chunk. */
function pngSize(file: string) {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("sprite scenes", () => {
  it("ids are unique and the companion knows every one", () => {
    const ids = SPRITE_SCENES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...SCENE_IDS].sort()).toEqual([...ids].sort());
  });

  for (const s of SPRITE_SCENES) {
    describe(s.id, () => {
      it("ships its thumb, credits and every layer at native size", () => {
        expect(existsSync(pub(s.thumb))).toBe(true);
        expect(existsSync(pub(`scenes/${s.id}/CREDITS.md`))).toBe(true);
        for (const l of s.layers) {
          const f = pub(l.src);
          expect(existsSync(f), l.src).toBe(true);
          const { w, h } = pngSize(f);
          const cols = s.columns ?? s.frameCount;
          const rows = Math.ceil(s.frameCount / cols);
          if (l.kind === "static" && w === s.width) expect(h, l.src).toBe(s.height);
          else {
            expect(w, `${l.src} is ${w}px wide`).toBe(s.width * cols);
            expect(h, `${l.src} is ${h}px tall`).toBe(s.height * rows);
          }
        }
      });

      it("keeps hotspots, presence and focus inside the art", () => {
        const inside = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x <= s.width && p.y <= s.height;
        for (const p of [...s.hotspots, ...(s.presence ?? []), s.focus, ...(s.focusPortrait ? [s.focusPortrait] : [])]) {
          expect(inside(p), JSON.stringify(p)).toBe(true);
        }
        expect(s.loop[1]).toBeLessThan(s.frameCount);
      });
    });
  }
});
