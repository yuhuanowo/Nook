import { z } from "zod";

/* The pack format (docs/scene-packs.md): every field named, every number bounded, nothing that could run or fetch. */

export const LANGS = ["zh-TW", "en"] as const;
export type PackLang = (typeof LANGS)[number];

const line = (max: number) => z.string().trim().min(1).max(max);
/** a text in both languages of the room */
const text = (max: number) => z.object({ "zh-TW": line(max), en: line(max) }).strict();
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .min(1)
  .max(40);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const coord = z.number().min(0).max(4096);
const point = z.object({ x: coord, y: coord }).strict();

/** a path inside the pack: relative, no "..", only png/webp (a sheet is a picture, never a script or an SVG) */
export const filePath = z
  .string()
  .max(120)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*\.(png|webp)$/i)
  .refine((p) => !p.includes("..") && !p.includes("//"), "path");

const Layer = z
  .object({
    id: slug.max(24),
    src: filePath,
    kind: z.enum(["static", "loop", "thunder"]),
    blend: z.enum(["source-over", "soft-light", "hard-light", "multiply", "screen"]).optional(),
    depth: z.number().min(-60).max(60).optional(),
    rain: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    light: z.boolean().optional(),
  })
  .strict();

const Hotspot = z
  .object({
    id: slug.max(24),
    x: coord,
    y: coord,
    label: text(60),
    action: z.enum(["lamp", "window", "sound", "tasks", "timer"]),
    sound: z
      .string()
      .regex(/^[a-z]{2,16}$/)
      .optional(),
  })
  .strict();

const range = z.tuple([int(0, 4095), int(0, 4095)]);

export const SceneDefSchema = z
  .object({
    id: slug.min(2),
    names: text(60),
    width: int(16, 1024),
    height: int(16, 1024),
    frameMs: int(16, 2000),
    frameCount: int(1, 2048),
    columns: int(1, 64).optional(),
    loop: range,
    thunder: range.optional(),
    depicts: z.enum(["night", "day", "dusk", "any"]),
    season: z.enum(["spring", "summer", "autumn", "winter"]).optional(),
    layers: z.array(Layer).min(1).max(24),
    hotspots: z.array(Hotspot).max(12),
    presence: z.array(point).max(24).optional(),
    glows: z
      .array(z.object({ x: coord, y: coord, r: z.number().min(1).max(512), color: z.string().regex(/^\d{1,3},\d{1,3},\d{1,3}$/), strength: z.number().min(0).max(1) }).strict())
      .max(8)
      .optional(),
    sheltered: z.boolean().optional(),
    light: hex,
    ink: z.object({ color: hex, accent: hex }).strict().optional(),
    dim: z.number().min(0).max(0.6),
    thumb: filePath,
    focus: point,
    focusPortrait: point.optional(),
    credit: z
      .object({
        author: line(80),
        /** the artist's page, shown as a link; never fetched */
        url: z
          .string()
          .max(200)
          .regex(/^https:\/\/[^\s]+$/),
        /** the artwork's own title, when it has one */
        title: line(80).optional(),
        licence: text(160).optional(),
      })
      .strict(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    if (s.loop[0] > s.loop[1] || s.loop[1] >= s.frameCount) bad(["loop"], "must lie inside the frames, start first");
    if (s.thunder && (s.thunder[0] > s.thunder[1] || s.thunder[1] >= s.frameCount)) bad(["thunder"], "must lie inside the frames, start first");
    if (s.columns && s.columns > s.frameCount) bad(["columns"], "more columns than frames");
    const inside = (p: { x: number; y: number }, path: (string | number)[]) => {
      if (p.x > s.width || p.y > s.height) bad(path, "outside the picture");
    };
    s.hotspots.forEach((h, i) => {
      inside(h, ["hotspots", i]);
      if ((h.action === "sound") !== !!h.sound) bad(["hotspots", i, "sound"], 'a sound goes with action "sound", and only with it');
    });
    s.presence?.forEach((p, i) => inside(p, ["presence", i]));
    s.glows?.forEach((g, i) => inside(g, ["glows", i]));
    inside(s.focus, ["focus"]);
    if (s.focusPortrait) inside(s.focusPortrait, ["focusPortrait"]);
    for (const [name, list] of [
      ["layers", s.layers.map((l) => l.id)],
      ["hotspots", s.hotspots.map((h) => h.id)],
    ] as const) {
      if (new Set(list).size !== list.length) bad([name], "ids repeat");
    }
    if (!s.layers.some((l) => l.kind !== "thunder")) bad(["layers"], "needs a layer that is not thunder-only");
  });
export type SceneDef = z.infer<typeof SceneDefSchema>;

export const PackSchema = z
  .object({
    format: z.literal(1),
    name: line(60),
    scenes: z.array(SceneDefSchema).min(1),
  })
  .strict();
export type PackJson = z.infer<typeof PackSchema>;

/** a scene as the room receives it: files are addressed by the hash of their bytes */
export interface SiteSceneWire extends Omit<SceneDef, "layers" | "thumb"> {
  layers: (Omit<SceneDef["layers"][number], "src"> & { src: string })[];
  thumb: string;
  /** which pack it came from */
  pack: string;
}
