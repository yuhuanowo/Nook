import { crc32, deflateRawSync } from "node:zlib";

/** Small valid-looking pictures and zips for tests (only the header of a picture is ever read). */
const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
export const png = (w: number, h: number, pad = 0) =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32be(13), 0x49, 0x48, 0x44, 0x52, ...u32be(w), ...u32be(h), 8, 6, 0, 0, 0, 0, 0, 0, 0, ...u32be(0), ...new Array(pad).fill(7)]);
/** a lossless WebP header with the given size */
export const webp = (w: number, h: number) => {
  const bits = (w - 1) | ((h - 1) << 14);
  return Uint8Array.from(
    [..."RIFF"]
      .map((c) => c.charCodeAt(0))
      .concat(
        [30, 0, 0, 0],
        [..."WEBPVP8L"].map((c) => c.charCodeAt(0)),
        [10, 0, 0, 0, 0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >>> 24) & 255, 0, 0, 0, 0, 0],
      ),
  );
};
export const svg = () => new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

/** a scene of 4 frames (2 columns \u00d7 2 rows) of 24\u00d716 pixels */
export const sceneDef = (id = "test-hill", over: Record<string, unknown> = {}) => ({
  id,
  names: { "zh-TW": "\u5c0f\u5c71\u4e18", en: "Little hill" },
  width: 24,
  height: 16,
  frameMs: 100,
  frameCount: 4,
  columns: 2,
  loop: [0, 3],
  depicts: "day",
  layers: [{ id: "bg", src: `${id}/sheet.png`, kind: "loop" }],
  hotspots: [
    { id: "lamp", x: 3, y: 4, label: { "zh-TW": "\u71c8", en: "Lamp" }, action: "lamp" },
    { id: "wind", x: 10, y: 6, label: { "zh-TW": "\u98a8", en: "Wind" }, action: "sound", sound: "wind" },
  ],
  presence: [{ x: 5, y: 9 }],
  light: "#ffd59a",
  dim: 0.1,
  thumb: `${id}/thumb.png`,
  focus: { x: 10, y: 6 },
  credit: { author: "Someone", url: "https://example.com/someone" },
  ...over,
});

export function packFiles(ids = ["test-hill"], over: (id: string) => Record<string, unknown> = () => ({})): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  files.set("pack.json", new TextEncoder().encode(JSON.stringify({ format: 1, name: "Test pack", scenes: ids.map((id) => sceneDef(id, over(id))) })));
  for (const id of ids) {
    files.set(`${id}/sheet.png`, png(48, 32));
    files.set(`${id}/thumb.png`, png(160, 90));
  }
  return files;
}

export interface RawEntry {
  name: string;
  data: Uint8Array;
  method?: 0 | 8;
  /** what the directory claims; defaults to the truth */
  usize?: number;
  csize?: number;
  flags?: number;
  crc?: number;
}

/** A zip written by hand, so a test can make the lies a real file would tell. */
export function rawZip(entries: RawEntry[], opts: { zip64?: boolean } = {}): Uint8Array {
  const out: number[] = [];
  const dir: number[] = [];
  const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => Math.floor(n / 2 ** (8 * i)) & 255);
  for (const e of entries) {
    const method = e.method ?? 8;
    const body = method === 8 ? deflateRawSync(e.data) : e.data;
    const name = [...new TextEncoder().encode(e.name)];
    const crc = e.crc ?? crc32(e.data);
    const csize = e.csize ?? body.length;
    const usize = e.usize ?? e.data.length;
    const at = out.length;
    out.push(
      ...le(0x04034b50, 4),
      ...le(20, 2),
      ...le(e.flags ?? 0, 2),
      ...le(method, 2),
      ...le(0, 4),
      ...le(crc, 4),
      ...le(csize, 4),
      ...le(usize, 4),
      ...le(name.length, 2),
      ...le(0, 2),
      ...name,
      ...body,
    );
    dir.push(
      ...le(0x02014b50, 4),
      ...le(20, 2),
      ...le(20, 2),
      ...le(e.flags ?? 0, 2),
      ...le(method, 2),
      ...le(0, 4),
      ...le(crc, 4),
      ...le(csize, 4),
      ...le(usize, 4),
      ...le(name.length, 2),
      ...le(0, 2),
      ...le(0, 2),
      ...le(0, 2),
      ...le(0, 2),
      ...le(0, 4),
      ...le(at, 4),
      ...name,
    );
  }
  const start = out.length;
  const n = opts.zip64 ? 0xffff : entries.length;
  out.push(...dir, ...le(0x06054b50, 4), ...le(0, 2), ...le(0, 2), ...le(n, 2), ...le(n, 2), ...le(dir.length, 4), ...le(start, 4), ...le(0, 2));
  return Uint8Array.from(out);
}

export const zipOf = (files: Map<string, Uint8Array>) => rawZip([...files].map(([name, data]) => ({ name, data })));
