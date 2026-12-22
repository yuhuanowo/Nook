import "server-only";
import { toJpeg } from "./extract";
import { fileBytes } from "./library";

/*
 * What a page looks like, for the companion. Extracted text loses what a drawing says (a circuit and its values, a graph,
 * a formula set in pieces), and slides are mostly drawings: those pages are handed over as pictures next to their text.
 */

export interface PageView {
  page: number;
  /** base64 JPEG */
  data: string;
}

/** A page of running text draws a rule or two; one with a figure or a built-up formula draws more. */
const LINES = 20;

/** Pages `from`..`to` that hold drawings, as pictures; stops after `max` and says up to which page it looked. */
export async function pageViews(bytes: Buffer, from: number, to: number, max: number): Promise<{ views: PageView[]; to: number }> {
  const { getDocumentProxy, getResolvedPDFJS, renderPageAsImage } = await import("unpdf");
  const { OPS } = await getResolvedPDFJS();
  const pictures = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const last = Math.min(to, pdf.numPages);
  const views: PageView[] = [];
  try {
    for (let page = from; page <= last; page++) {
      const { fnArray } = await (await pdf.getPage(page)).getOperatorList();
      if (!fnArray.some((f) => pictures.has(f)) && fnArray.filter((f) => f === OPS.constructPath).length < LINES) continue;
      if (views.length >= max) return { views, to: page - 1 };
      const png = (await renderPageAsImage(pdf, page, { canvasImport: () => import("@napi-rs/canvas"), scale: 1.5 })) as unknown as ArrayBuffer;
      views.push({ page, data: (await toJpeg(Buffer.from(png), 900, 68)).toString("base64") });
    }
    return { views, to };
  } finally {
    await pdf.cleanup().catch(() => {});
  }
}

/** "/api/study/files/<id>/pages/8?crop=5,12,60,45" as a note or a PDF names a figure, or null. */
export function figureRef(url: string): { id: string; page: number; crop: string | null } | null {
  const m = /^\/api\/study\/files\/([\w-]{1,80})\/pages\/(\d{1,4})(?:\?crop=([\d.,]{1,60}))?$/.exec(url.trim());
  return m ? { id: m[1], page: Number(m[2]), crop: m[3] ?? null } : null;
}

/** left,top,right,bottom in percent, as fractions; the whole page when it isn't one (or is a sliver). */
export function cropOf(s: string | null): [number, number, number, number] {
  const n = (s ?? "").split(",").map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return [0, 0, 1, 1];
  const [l, t, r, b] = n.map((x) => Math.min(100, Math.max(0, x)) / 100);
  return r - l < 0.05 || b - t < 0.05 ? [0, 0, 1, 1] : [l, t, r, b];
}

/** Where the drawing is inside a picture (left, top, right, bottom), with a little air: everything unlike the corner's colour. */
export function inkBox(px: ArrayLike<number>, w: number, h: number, air = 14): [number, number, number, number] {
  const ink = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 48;
  };
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (ink(x, y)) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  // blank, or a sliver: left as it was
  if (x1 - x0 < w * 0.1 || y1 - y0 < h * 0.1) return [0, 0, w, h];
  return [Math.max(0, x0 - air), Math.max(0, y0 - air), Math.min(w, x1 + 1 + air), Math.min(h, y1 + 1 + air)];
}

/** One page of a person's PDF (or a part of it) as a JPEG, sharp enough to print; null when there is no such page. */
export async function pagePicture(userId: string, fileId: string, page: number, crop: string | null): Promise<Buffer | null> {
  const got = await fileBytes(userId, fileId);
  if (!got || got.file.kind !== "pdf" || !Number.isInteger(page) || page < 1 || page > got.file.pages) return null;
  const [{ getDocumentProxy, renderPageAsImage }, { createCanvas, loadImage }] = await Promise.all([import("unpdf"), import("@napi-rs/canvas")]);
  const pdf = await getDocumentProxy(new Uint8Array(got.bytes));
  const png = (await renderPageAsImage(pdf, page, { canvasImport: () => import("@napi-rs/canvas"), scale: 2.5 })) as unknown as ArrayBuffer;
  const img = await loadImage(Buffer.from(png));
  const [l, t, r, b] = cropOf(crop);
  const [w, h] = [Math.round(img.width * (r - l)), Math.round(img.height * (b - t))];
  const c = createCanvas(w, h);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, img.width * l, img.height * t, w, h, 0, 0, w, h);
  if (!crop) return c.toBuffer("image/jpeg", 85);
  // a box drawn by eye leaves blank edges, and the figure ends up small in the middle: they go
  const [x0, y0, x1, y1] = inkBox(ctx.getImageData(0, 0, w, h).data, w, h);
  const out = createCanvas(x1 - x0, y1 - y0);
  out.getContext("2d").drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return out.toBuffer("image/jpeg", 85);
}
