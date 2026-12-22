/*
 * How an uploaded file is served back from the site's own origin. The type is whatever the uploader's browser
 * declared, so it decides nothing by itself: only formats that can't carry script open inline (and the bytes must
 * look like the type); everything else, SVG and HTML included, is downloaded.
 */

const RASTER: Record<string, (b: Buffer) => boolean> = {
  "image/png": (b) => b.subarray(0, 4).toString("hex") === "89504e47",
  "image/jpeg": (b) => b.subarray(0, 3).toString("hex") === "ffd8ff",
  "image/gif": (b) => b.subarray(0, 3).toString("latin1") === "GIF",
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  "image/avif": (b) => b.subarray(4, 8).toString("latin1") === "ftyp",
  "image/bmp": (b) => b.subarray(0, 2).toString("latin1") === "BM",
};
const AUDIO = /^audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|ogg|opus|wav|x-wav|wave|webm|flac|x-flac)$/;

/** The type to serve inline, or null to send it as a download. */
export function inlineType(declared: string, bytes: Buffer): string | null {
  const t = declared.split(";")[0].trim().toLowerCase();
  if (t === "application/pdf") return bytes.subarray(0, 5).toString("latin1") === "%PDF-" ? "application/pdf" : null;
  if (RASTER[t]) return RASTER[t](bytes) ? t : null;
  if (AUDIO.test(t)) return t;
  // notes, code, csv, markdown: shown as plain text, never parsed as markup
  if (t === "text/plain" || t === "text/markdown" || t === "text/csv" || t === "text/x-markdown") return "text/plain; charset=utf-8";
  return null;
}
