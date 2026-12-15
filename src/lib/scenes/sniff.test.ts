import { describe, expect, it } from "vitest";
import { sniffMedia, stripMetadata } from "./sniff";

const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

/** a GIF with `frames` 1x1 images */
const gif = (frames: number) => {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
  return bytes("GIF89a", [1, 0, 1, 0, 0, 0, 0], ...Array.from({ length: frames }, () => frame), [0x3b]);
};
const png = (animated: boolean) =>
  bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a], u32(13), "IHDR", new Array(13).fill(0), u32(0), ...(animated ? [u32(8), "acTL", new Array(8).fill(0), u32(0)] : []), u32(0), "IDAT", u32(0));
const ftyp = (major: string, ...compat: string[]) => bytes(u32(16 + compat.length * 4), "ftyp", major, [0, 0, 0, 0], ...compat);

describe("sniffMedia: what a file really is", () => {
  it("knows every accepted type from its bytes", () => {
    expect(sniffMedia(bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF"))).toMatchObject({ ok: true, mime: "image/jpeg", kind: "image", animated: false });
    expect(sniffMedia(png(false))).toMatchObject({ ok: true, mime: "image/png", animated: false });
    expect(sniffMedia(bytes("RIFF", le32(20), "WEBPVP8 ", new Array(12).fill(0)))).toMatchObject({ ok: true, mime: "image/webp", animated: false });
    expect(sniffMedia(ftyp("avif", "mif1"))).toMatchObject({ ok: true, mime: "image/avif", kind: "image", animated: false });
    expect(sniffMedia(ftyp("isom", "isom", "mp42"))).toMatchObject({ ok: true, mime: "video/mp4", kind: "video" });
    expect(sniffMedia(bytes([0x1a, 0x45, 0xdf, 0xa3], new Array(20).fill(0), "webm"))).toMatchObject({ ok: true, mime: "video/webm", kind: "video" });
  });

  it("ignores what the name or the claimed type says: it reads bytes only", () => {
    // a PNG is a PNG whatever it is called; the function never sees a name
    expect(sniffMedia(png(false))).toMatchObject({ mime: "image/png", ext: "png" });
  });

  it("tells animated pictures from still ones", () => {
    expect(sniffMedia(gif(1))).toMatchObject({ mime: "image/gif", animated: false });
    expect(sniffMedia(gif(3))).toMatchObject({ mime: "image/gif", animated: true });
    expect(sniffMedia(png(true))).toMatchObject({ mime: "image/png", animated: true });
    const vp8x = (flags: number) => bytes("RIFF", le32(30), "WEBPVP8X", le32(10), [flags, 0, 0, 0], new Array(6).fill(0));
    expect(sniffMedia(vp8x(0x02))).toMatchObject({ mime: "image/webp", animated: true });
    expect(sniffMedia(vp8x(0x00))).toMatchObject({ mime: "image/webp", animated: false });
    expect(sniffMedia(ftyp("avis", "avif"))).toMatchObject({ mime: "image/avif", animated: true });
  });

  it("refuses SVG, in the forms it hides in", () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(sniffMedia(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toEqual({ ok: false, reason: "svg" });
    expect(sniffMedia(text('<?xml version="1.0"?>\n<svg width="1"></svg>'))).toEqual({ ok: false, reason: "svg" });
    expect(sniffMedia(text("﻿  <SVG></SVG>"))).toEqual({ ok: false, reason: "svg" });
    expect(sniffMedia(text("<!-- hi --><svg></svg>"))).toEqual({ ok: false, reason: "svg" });
  });

  it("refuses everything else", () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(sniffMedia(text("<html><script>alert(1)</script></html>"))).toEqual({ ok: false, reason: "type" });
    expect(sniffMedia(text("%PDF-1.7"))).toEqual({ ok: false, reason: "type" });
    expect(sniffMedia(new Uint8Array(0))).toEqual({ ok: false, reason: "type" });
    expect(sniffMedia(ftyp("heic", "mif1"))).toEqual({ ok: false, reason: "type" });
    expect(sniffMedia(ftyp("qt  "))).toEqual({ ok: false, reason: "type" });
    // Matroska is not WebM
    expect(sniffMedia(bytes([0x1a, 0x45, 0xdf, 0xa3], new Array(20).fill(0), "matroska"))).toEqual({ ok: false, reason: "type" });
  });

  it("does not run off the end of a truncated file", () => {
    expect(sniffMedia(bytes("GIF89a", [1, 0])).ok).toBe(true);
    expect(sniffMedia(bytes("RIFF", [1, 2]))).toEqual({ ok: false, reason: "type" });
    expect(sniffMedia(bytes(u32(8), "ftyp"))).toEqual({ ok: false, reason: "type" });
  });
});

describe("stripMetadata", () => {
  const chunk = (tag: string, body: number[]) => bytes(tag, le32(body.length), body, body.length & 1 ? [0] : []);
  it("drops EXIF and XMP from a WebP and fixes the sizes", () => {
    const vp8x = chunk("VP8X", [0x02 | 0x08 | 0x04, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const body = [...vp8x, ...chunk("EXIF", [1, 2, 3, 4, 5]), ...chunk("XMP ", [9, 9]), ...chunk("VP8 ", [7, 7, 7, 7])];
    const file = bytes("RIFF", le32(4 + body.length), "WEBP", body);
    const out = stripMetadata(file, "image/webp");
    const text = new TextDecoder("latin1").decode(out);
    expect(text).not.toContain("EXIF");
    expect(text).not.toContain("XMP ");
    expect(text).toContain("VP8 ");
    // the extended header no longer announces metadata, but still the animation bit
    expect(out[20] & 0x0c).toBe(0);
    expect(out[20] & 0x02).toBe(0x02);
    const riff = new DataView(out.buffer, out.byteOffset).getUint32(4, true);
    expect(riff).toBe(out.length - 8);
    expect(sniffMedia(out)).toMatchObject({ mime: "image/webp", animated: true });
  });

  it("drops text and EXIF chunks from a PNG, keeps the picture's", () => {
    const c = (tag: string, n = 2) => Array.from(bytes(u32(n), tag, new Array(n).fill(1), u32(0)));
    const file = bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a], c("IHDR", 13), c("eXIf", 6), c("tEXt", 4), c("IDAT", 3), c("IEND", 0));
    const out = new TextDecoder("latin1").decode(stripMetadata(file, "image/png"));
    expect(out).not.toContain("eXIf");
    expect(out).not.toContain("tEXt");
    expect(out).toContain("IDAT");
    expect(out).toContain("IEND");
  });

  it("leaves other types alone", () => {
    const b = bytes([0xff, 0xd8, 0xff]);
    expect(stripMetadata(b, "image/gif")).toBe(b);
  });
});
