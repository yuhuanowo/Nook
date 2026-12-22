import { describe, expect, it } from "vitest";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import type { SpriteScene } from "@/engines/scene/sprite/types";
import { toDefinition, toSprite } from "./convert.ts";
import { SceneDefSchema, type SiteSceneWire } from "./schema.ts";

/** a built-in scene dressed as a site scene: names, labels and licence in both languages */
function dress(s: SpriteScene): SpriteScene {
  return {
    ...s,
    names: { "zh-TW": `${s.id} 中`, en: `${s.id} en` },
    hotspots: s.hotspots.map((h) => ({ ...h, labels: { "zh-TW": `${h.id} 中`, en: `${h.id} en` } })),
    credit: { ...s.credit, licenses: { "zh-TW": "授權", en: "licence" } },
  };
}
const paths = (s: SpriteScene) => ({ layers: Object.fromEntries(s.layers.map((l) => [l.id, `${s.id}/${l.id}.png`])), thumb: `${s.id}/thumb.png` });
/** the wire form: files as addresses */
const wire = (def: ReturnType<typeof toDefinition>): SiteSceneWire => ({
  ...def,
  layers: def.layers.map((l) => ({ ...l, src: `/api/site-scenes/file/${"0".repeat(64)}` })),
  thumb: `/api/site-scenes/file/${"1".repeat(64)}`,
  pack: "p",
});

describe("a scene definition and the engine's scene are the same thing", () => {
  for (const s of SPRITE_SCENES) {
    it(`${s.id} survives definition → pack format → room unchanged`, () => {
      const dressed = dress(s);
      const def = toDefinition(dressed, paths(s));
      // every built-in scene is a valid pack scene, fields like blend, depth, rain, thunder and light layers included
      const parsed = SceneDefSchema.safeParse(JSON.parse(JSON.stringify(def)));
      expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues)).toBe(true);
      const back = toSprite(wire(parsed.data!));
      // the same scene, apart from where its files live
      const strip = (x: SpriteScene) =>
        JSON.parse(
          JSON.stringify({
            ...x,
            layers: x.layers.map((l) => ({ ...l, src: "" })),
            thumb: "",
            hotspots: x.hotspots.map((h) => ({ ...h, label: "" })),
            site: undefined,
            pack: undefined,
            name: "",
            credit: { ...x.credit, license: "" },
          }),
        );
      expect(strip(back)).toEqual(strip(dressed));
      expect(back.names).toEqual(dressed.names);
      expect(back.hotspots.map((h) => h.labels)).toEqual(dressed.hotspots.map((h) => h.labels));
      expect(back.site).toBe(true);
    });
  }

  it("leaves out what a scene doesn't have, instead of writing nulls", () => {
    const def = toDefinition(dress(SPRITE_SCENES[1]), paths(SPRITE_SCENES[1]));
    expect(JSON.stringify(def)).not.toContain("null");
    expect(Object.values(def).every((v) => v !== undefined)).toBe(true);
  });
});
