"use client";

/**
 * Turn a file the person chose into a scene, on their device: check what it really is, shrink stills,
 * re-encode them (which drops EXIF/GPS), make a thumbnail and read the picture's light.
 */
import { readPicture } from "@/engines/scene/picture";
import { uuid } from "@/lib/uuid";
import { cleanName, fitWithin, looksPixelArt, thumbSize } from "./geometry";
import { MAX_EDGE, MAX_FILE_BYTES, MAX_THUMB_BYTES } from "./limits";
import { sniffMedia, stripMetadata } from "./sniff";
import type { SceneErrorCode, SceneMeta } from "./types";

export type Prepared = { ok: true; meta: SceneMeta; full: Blob; thumb: Blob } | { ok: false; code: SceneErrorCode };

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const encode = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));

/** a frame as a small still: WebP where the browser can make it, else whatever it gives */
async function still(src: CanvasImageSource, w: number, h: number, quality: number): Promise<Blob | null> {
  const c = canvas(w, h);
  const g = c.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  return encode(c, "image/webp", quality);
}

async function thumbnail(src: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const t = thumbSize(w, h);
  for (const q of [0.8, 0.6, 0.4]) {
    const b = await still(src, t.width, t.height, q);
    if (b && b.size <= MAX_THUMB_BYTES) return b;
  }
  return null;
}

function videoFrame(blob: Blob): Promise<{ frame: HTMLVideoElement; w: number; h: number; done: () => void } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const done = () => {
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
    };
    const timer = window.setTimeout(() => {
      done();
      resolve(null);
    }, 12_000);
    v.onerror = () => {
      clearTimeout(timer);
      done();
      resolve(null);
    };
    v.onloadedmetadata = () => {
      // a frame a little in, past a black first frame
      v.currentTime = Math.min(1, (v.duration || 0) / 4);
    };
    v.onseeked = () => {
      clearTimeout(timer);
      resolve({ frame: v, w: v.videoWidth, h: v.videoHeight, done });
    };
    v.src = url;
  });
}

export async function prepareScene(file: File): Promise<Prepared> {
  if (file.size > MAX_FILE_BYTES) return { ok: false, code: "tooBig" };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, code: "decode" };
  }
  const kind = sniffMedia(bytes);
  if (!kind.ok) return { ok: false, code: kind.reason };
  const typed = new Blob([bytes as BlobPart], { type: kind.mime });
  const now = Date.now();
  const base = { id: uuid(), name: cleanName(file.name), light: "", brightness: 0.3, focusX: 0.5, focusY: 0.5, dim: 0, deleted: false, createdAt: now, updatedAt: now };

  if (kind.kind === "video") {
    const f = await videoFrame(typed);
    if (!f || !f.w || !f.h) return { ok: false, code: "decode" };
    try {
      const look = readPicture(f.frame);
      const thumb = await thumbnail(f.frame, f.w, f.h);
      if (!thumb) return { ok: false, code: "decode" };
      return {
        ok: true,
        full: typed,
        thumb,
        meta: {
          ...base,
          ...look,
          kind: "video",
          mime: kind.mime,
          thumbMime: thumb.type || "image/webp",
          width: f.w,
          height: f.h,
          size: typed.size,
          thumbSize: thumb.size,
          animated: false,
          pixelated: false,
        },
      };
    } finally {
      f.done();
    }
  }

  let bitmap: ImageBitmap;
  try {
    // the browser applies the photo's rotation here; it is baked in before the EXIF is dropped
    bitmap = await createImageBitmap(typed, { imageOrientation: "from-image" });
  } catch {
    return { ok: false, code: "decode" };
  }
  try {
    const { width: w0, height: h0 } = bitmap;
    const look = readPicture(bitmap);
    const small = looksPixelArt(w0, h0);
    let full: Blob;
    let w = w0;
    let h = h0;
    if (kind.animated) {
      // animation can't survive a canvas: kept as it is, minus the metadata chunks we know how to drop
      full = new Blob([stripMetadata(bytes, kind.mime) as BlobPart], { type: kind.mime });
    } else {
      const fit = fitWithin(w0, h0, MAX_EDGE);
      w = fit.width;
      h = fit.height;
      // pixel art is kept exact (lossless); photos at a quality that is hard to tell apart
      const enc = await still(bitmap, w, h, small ? 1 : 0.88);
      if (!enc) return { ok: false, code: "decode" };
      full = enc;
    }
    if (full.size > MAX_FILE_BYTES) return { ok: false, code: "tooBig" };
    const thumb = await thumbnail(bitmap, w0, h0);
    if (!thumb) return { ok: false, code: "decode" };
    return {
      ok: true,
      full,
      thumb,
      meta: {
        ...base,
        ...look,
        kind: "image",
        mime: full.type || kind.mime,
        thumbMime: thumb.type || "image/webp",
        width: w,
        height: h,
        size: full.size,
        thumbSize: thumb.size,
        animated: kind.animated,
        pixelated: small,
      },
    };
  } finally {
    bitmap.close();
  }
}
