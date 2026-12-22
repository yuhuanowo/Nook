import type { SpriteScene } from "../../engines/scene/sprite/types.ts";
import type { SceneDef, SiteSceneWire } from "./schema.ts";

/*
 * A scene definition and the room's SpriteScene are the same thing in two spellings: the pack spells text in
 * both languages and files as paths; the room wants one language and URLs. This is that translation, both ways,
 * kept apart from the engine so a round trip can be tested.
 */
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** the definition as the room uses it (names and labels carry both languages; `name`/`label` are the Chinese ones until a language is picked) */
export function toSprite(w: SiteSceneWire): SpriteScene {
  return drop({
    id: w.id,
    name: w.names["zh-TW"],
    names: w.names,
    site: true as const,
    pack: w.pack,
    width: w.width,
    height: w.height,
    frameMs: w.frameMs,
    frameCount: w.frameCount,
    columns: w.columns,
    loop: w.loop,
    thunder: w.thunder,
    depicts: w.depicts,
    season: w.season,
    layers: w.layers.map((l) => drop({ ...l })),
    hotspots: w.hotspots.map((h) => drop({ id: h.id, x: h.x, y: h.y, label: h.label["zh-TW"], labels: h.label, action: h.action, sound: h.sound })),
    presence: w.presence,
    glows: w.glows,
    sheltered: w.sheltered,
    light: w.light,
    ink: w.ink,
    dim: w.dim,
    thumb: w.thumb,
    focus: w.focus,
    focusPortrait: w.focusPortrait,
    credit: drop({
      title: w.credit.title ?? w.names["zh-TW"],
      author: w.credit.author,
      url: w.credit.url,
      license: w.credit.licence?.["zh-TW"] ?? "",
      licenses: w.credit.licence,
    }),
  }) as SpriteScene;
}

/** The other way: what a pack's pack.json holds for a scene (files are paths in the pack). */
export function toDefinition(s: SpriteScene, paths: { layers: Record<string, string>; thumb: string }): SceneDef {
  return drop({
    id: s.id,
    names: s.names,
    width: s.width,
    height: s.height,
    frameMs: s.frameMs,
    frameCount: s.frameCount,
    columns: s.columns,
    loop: s.loop,
    thunder: s.thunder,
    depicts: s.depicts,
    season: s.season,
    layers: s.layers.map((l) => drop({ ...l, src: paths.layers[l.id] })),
    hotspots: s.hotspots.map((h) => drop({ id: h.id, x: h.x, y: h.y, label: h.labels, action: h.action, sound: h.sound })),
    presence: s.presence,
    glows: s.glows,
    sheltered: s.sheltered,
    light: s.light,
    ink: s.ink,
    dim: s.dim,
    thumb: paths.thumb,
    focus: s.focus,
    focusPortrait: s.focusPortrait,
    credit: drop({ author: s.credit.author, url: s.credit.url, title: s.credit.title, licence: s.credit.licenses }),
  }) as SceneDef;
}
