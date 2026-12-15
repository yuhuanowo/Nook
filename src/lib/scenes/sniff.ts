/** Find out what a file really is from its first bytes; the name and the claimed type are ignored. */
export interface Sniffed {
  kind: "image" | "video";
  mime: string;
  ext: string;
  /** more than one frame (GIF, APNG, animated WebP/AVIF); video is not "animated", it is video */
  animated: boolean;
}
export type SniffResult = ({ ok: true } & Sniffed) | { ok: false; reason: "svg" | "type" };

const ascii = (b: Uint8Array, at: number, s: string) => {
  if (at + s.length > b.length) return false;
  for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
  return true;
};
const u32be = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

const MP4_BRANDS = ["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "mp71", "avc1", "M4V ", "M4VH", "dash", "f4v "];

function looksLikeSvg(b: Uint8Array): boolean {
  let head = "";
  for (let i = 0; i < Math.min(b.length, 2048); i++) head += String.fromCharCode(b[i]);
  const s = head
    .replace(/^﻿|^\xEF\xBB\xBF/, "")
    .trimStart()
    .toLowerCase();
  return s.startsWith("<svg") || ((s.startsWith("<?xml") || s.startsWith("<!doctype svg") || s.startsWith("<!--")) && s.includes("<svg"));
}

/** frames in a GIF, by walking its blocks (stops at 2: that is all anyone needs to know) */
function gifFrames(b: Uint8Array): number {
  let p = 13;
  if (b.length < 13) return 1;
  if (b[10] & 0x80) p += 3 * (1 << ((b[10] & 7) + 1));
  let frames = 0;
  while (p < b.length) {
    const t = b[p];
    if (t === 0x3b) break;
    if (t === 0x21) {
      p += 2;
      while (p < b.length && b[p] !== 0) p += b[p] + 1;
      p++;
    } else if (t === 0x2c) {
      frames++;
      if (frames >= 2) return frames;
      const flags = b[p + 9];
      p += 10;
      if (flags & 0x80) p += 3 * (1 << ((flags & 7) + 1));
      p++; // LZW minimum code size
      while (p < b.length && b[p] !== 0) p += b[p] + 1;
      p++;
    } else return Math.max(frames, 1);
  }
  return Math.max(frames, 1);
}

/** an APNG announces itself with an acTL chunk before the image data */
function isApng(b: Uint8Array): boolean {
  let p = 8;
  while (p + 8 <= b.length) {
    const len = u32be(b, p);
    if (ascii(b, p + 4, "acTL")) return true;
    if (ascii(b, p + 4, "IDAT")) return false;
    p += 12 + len;
  }
  return false;
}

export function sniffMedia(b: Uint8Array): SniffResult {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ok: true, kind: "image", mime: "image/jpeg", ext: "jpg", animated: false };
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, "PNG") && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return { ok: true, kind: "image", mime: "image/png", ext: "png", animated: isApng(b) };
  }
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) return { ok: true, kind: "image", mime: "image/gif", ext: "gif", animated: gifFrames(b) > 1 };
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) {
    const animated = ascii(b, 12, "VP8X") && b.length > 20 && (b[20] & 0x02) !== 0;
    return { ok: true, kind: "image", mime: "image/webp", ext: "webp", animated };
  }
  if (ascii(b, 4, "ftyp")) {
    const major = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (major === "avif") return { ok: true, kind: "image", mime: "image/avif", ext: "avif", animated: false };
    if (major === "avis") return { ok: true, kind: "image", mime: "image/avif", ext: "avif", animated: true };
    const boxLen = Math.min(u32be(b, 0), b.length, 256);
    const compat: string[] = [major];
    for (let p = 16; p + 4 <= boxLen; p += 4) compat.push(String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]));
    // a HEIC photo has an ftyp box too; it is not video
    if (compat.some((x) => x === "avif" || x === "heic" || x === "heix" || x === "mif1")) return { ok: false, reason: "type" };
    if (compat.some((x) => MP4_BRANDS.includes(x))) return { ok: true, kind: "video", mime: "video/mp4", ext: "mp4", animated: false };
    return { ok: false, reason: "type" };
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    // the EBML header's DocType tells WebM from Matroska
    const head = new TextDecoder("latin1").decode(b.subarray(0, Math.min(b.length, 64)));
    if (head.includes("webm")) return { ok: true, kind: "video", mime: "video/webm", ext: "webm", animated: false };
    return { ok: false, reason: "type" };
  }
  if (looksLikeSvg(b)) return { ok: false, reason: "svg" };
  return { ok: false, reason: "type" };
}

/** the same file with its metadata chunks (EXIF with the place, XMP) dropped, for formats we keep byte-for-byte otherwise */
export function stripMetadata(b: Uint8Array, mime: string): Uint8Array {
  if (mime === "image/webp" && ascii(b, 0, "RIFF")) return stripWebp(b);
  if (mime === "image/png") return stripPng(b);
  return b;
}

function stripWebp(b: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [b.subarray(0, 12)];
  let p = 12;
  let size = 12;
  while (p + 8 <= b.length) {
    const len = (b[p + 4] | (b[p + 5] << 8) | (b[p + 6] << 16) | (b[p + 7] << 24)) >>> 0; // little-endian in RIFF
    const total = 8 + len + (len & 1);
    const end = Math.min(p + total, b.length);
    if (!ascii(b, p, "EXIF") && !ascii(b, p, "XMP ")) {
      const chunk = b.slice(p, end);
      // the extended header lists which metadata chunks follow: none now
      if (ascii(b, p, "VP8X")) chunk[8] &= ~(0x08 | 0x04);
      out.push(chunk);
      size += chunk.length;
    }
    p += total;
  }
  const res = new Uint8Array(size);
  let at = 0;
  for (const part of out) {
    res.set(part, at);
    at += part.length;
  }
  const riff = res.length - 8;
  res[4] = riff & 255;
  res[5] = (riff >> 8) & 255;
  res[6] = (riff >> 16) & 255;
  res[7] = (riff >>> 24) & 255;
  return res;
}

function stripPng(b: Uint8Array): Uint8Array {
  const drop = ["eXIf", "tEXt", "iTXt", "zTXt", "tIME"];
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let p = 8;
  while (p + 12 <= b.length) {
    const end = Math.min(p + 12 + u32be(b, p), b.length);
    if (!drop.some((n) => ascii(b, p + 4, n))) parts.push(b.subarray(p, end));
    p = end;
  }
  const res = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of parts) {
    res.set(x, at);
    at += x.length;
  }
  return res;
}
