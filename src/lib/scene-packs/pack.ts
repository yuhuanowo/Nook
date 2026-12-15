import { createHash } from "node:crypto";
import { imageSize } from "./image-size.ts";
import { PACK_LIMITS } from "./limits.ts";
import { PackSchema, type SceneDef } from "./schema.ts";
import { readZip, ZipError, type ZipLimits } from "./zip.ts";
import { sniffMedia } from "../scenes/sniff.ts";

export type PackFailure =
  | "notZip"
  | "tooManyFiles"
  | "fileTooBig"
  | "totalTooBig"
  | "unsafePath"
  | "encrypted"
  | "unsupported"
  | "corrupt"
  | "bomb"
  | "duplicate"
  | "noManifest"
  | "invalid"
  | "missingFile"
  | "notAPicture"
  | "svg"
  | "wrongSize"
  | "reservedId"
  | "unknownSound"
  | "unusedFile"
  | "tooBigImage";

/** Why a pack was refused: `code` picks the message, `detail` says exactly where (not translated). */
export class PackError extends Error {
  code: PackFailure;
  detail: string;
  constructor(code: PackFailure, detail: string) {
    super(`${code}: ${detail}`);
    this.code = code;
    this.detail = detail;
  }
}

export interface PackFile {
  path: string;
  bytes: Uint8Array;
  mime: "image/png" | "image/webp";
  hash: string;
  width: number;
  height: number;
}
export interface ParsedScene {
  def: SceneDef;
  files: PackFile[];
}
export interface ParsedPack {
  name: string;
  scenes: ParsedScene[];
}
export interface PackOptions {
  /** ids a pack may not take (the built-in scenes) */
  reserved?: ReadonlySet<string>;
  /** the sounds a hotspot may play; omitted = not checked */
  sounds?: readonly string[];
}

const limits: ZipLimits = { entries: PACK_LIMITS.entries, fileBytes: PACK_LIMITS.fileBytes, totalBytes: PACK_LIMITS.totalBytes, ratio: PACK_LIMITS.ratio };

/** the sheet size a scene's frames call for: the grid of frames, one frame each */
export function sheetSize(s: Pick<SceneDef, "width" | "height" | "frameCount" | "columns">) {
  const cols = s.columns ?? s.frameCount;
  return { width: s.width * cols, height: s.height * Math.ceil(s.frameCount / cols) };
}

export function parsePackZip(bytes: Uint8Array, opts: PackOptions = {}): ParsedPack {
  try {
    return parsePackFiles(readZip(bytes, limits), opts);
  } catch (e) {
    if (e instanceof ZipError) throw new PackError(e.code, e.message);
    throw e;
  }
}

/** The same checks for files already unpacked (the build script reads a folder). Throws PackError. */
export function parsePackFiles(files: Map<string, Uint8Array>, opts: PackOptions = {}): ParsedPack {
  const manifest = files.get("pack.json");
  if (!manifest) throw new PackError("noManifest", "pack.json is missing from the top of the zip");
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(manifest));
  } catch {
    throw new PackError("invalid", "pack.json is not valid JSON");
  }
  const parsed = PackSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "pack.json"}: ${i.message}`);
    throw new PackError("invalid", issues.join("; "));
  }
  const pack = parsed.data;
  if (pack.scenes.length > PACK_LIMITS.scenesPerPack) throw new PackError("invalid", `${pack.scenes.length} scenes (at most ${PACK_LIMITS.scenesPerPack})`);
  const ids = pack.scenes.map((s) => s.id);
  if (new Set(ids).size !== ids.length) throw new PackError("duplicate", "two scenes share an id");

  const used = new Set<string>(["pack.json"]);
  const scenes: ParsedScene[] = [];
  const cache = new Map<string, PackFile>();
  const load = (path: string, where: string): PackFile => {
    const have = cache.get(path);
    if (have) return have;
    const b = files.get(path);
    if (!b) throw new PackError("missingFile", `${where}: ${path} is not in the zip`);
    // the type comes from the bytes: what the name says does not count
    const kind = sniffMedia(b);
    if (!kind.ok) throw new PackError(kind.reason === "svg" ? "svg" : "notAPicture", `${where}: ${path}`);
    if (kind.kind !== "image" || (kind.mime !== "image/png" && kind.mime !== "image/webp") || kind.animated)
      throw new PackError("notAPicture", `${where}: ${path} is ${kind.mime}${kind.animated ? " (animated)" : ""}; use a still PNG or WebP`);
    const size = imageSize(b, kind.mime);
    if (!size) throw new PackError("notAPicture", `${where}: ${path} has no readable size`);
    if (size.width < 1 || size.height < 1 || size.width > PACK_LIMITS.imageSide || size.height > PACK_LIMITS.imageSide || size.width * size.height > PACK_LIMITS.imagePixels) {
      throw new PackError("tooBigImage", `${where}: ${path} is ${size.width}x${size.height}`);
    }
    const f: PackFile = { path, bytes: b, mime: kind.mime, hash: createHash("sha256").update(b).digest("hex"), ...size };
    cache.set(path, f);
    return f;
  };

  for (const def of pack.scenes) {
    if (opts.reserved?.has(def.id)) throw new PackError("reservedId", `${def.id} is a built-in scene`);
    if (opts.sounds) for (const h of def.hotspots) if (h.sound && !opts.sounds.includes(h.sound)) throw new PackError("unknownSound", `${def.id}.${h.id}: ${h.sound}`);
    const sf = new Map<string, PackFile>();
    const add = (path: string, where: string) => {
      used.add(path);
      sf.set(path, load(path, `${def.id} ${where}`));
      return sf.get(path)!;
    };
    const t = add(def.thumb, "thumb");
    if (t.width / t.height < 1.3 || t.width / t.height > 2.2) throw new PackError("wrongSize", `${def.id} thumb is ${t.width}x${t.height}; it should be about 16:9`);
    const want = sheetSize(def);
    for (const l of def.layers) {
      const f = add(l.src, `layer ${l.id}`);
      // a static layer may be one frame; anything else is the whole grid
      const one = l.kind === "static" && f.width === def.width;
      const ok = one ? f.height === def.height : f.width === want.width && f.height === want.height;
      if (!ok) throw new PackError("wrongSize", `${def.id} layer ${l.id}: ${l.src} is ${f.width}x${f.height}, expected ${want.width}x${want.height}`);
    }
    scenes.push({ def, files: [...sf.values()] });
  }
  for (const p of files.keys()) if (!used.has(p)) throw new PackError("unusedFile", p);
  return { name: pack.name, scenes };
}
