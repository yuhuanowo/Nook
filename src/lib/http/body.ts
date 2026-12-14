import { apiMessage } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";

/** The body as JSON, never reading past `max` bytes. `data` is null when it isn't valid JSON. */
export async function readJson(req: Request, max: number): Promise<{ tooLarge: false; data: unknown } | { tooLarge: true; data: null }> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return { tooLarge: true, data: null };
  if (!req.body) return { tooLarge: false, data: null };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel().catch(() => {});
      return { tooLarge: true, data: null };
    }
    chunks.push(value);
  }
  try {
    return { tooLarge: false, data: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { tooLarge: false, data: null };
  }
}

export const tooLarge = (lang: Lang) => Response.json({ error: apiMessage(lang, "tooLarge") }, { status: 413 });
export const tooMany = (lang: Lang) => Response.json({ error: apiMessage(lang, "tooMany") }, { status: 429 });

/** True when the declared size already says the body is too big (check before formData(), which buffers it all). */
export const declaredTooLarge = (req: Request, max: number) => {
  const n = Number(req.headers.get("content-length"));
  return Number.isFinite(n) && n > max;
};

/** For small bodies: the JSON, or `fallback` when it is invalid or over `max` (the schema check after it then answers 400). */
export async function jsonOr<T>(req: Request, fallback: T, max = 100 * 1024): Promise<unknown | T> {
  const r = await readJson(req, max);
  return r.tooLarge || r.data === null ? fallback : r.data;
}

/** Read a multipart body, giving up as soon as it passes `max` bytes instead of buffering whatever is sent. */
export async function readCappedForm(req: Request, max: number): Promise<FormData | "too-big" | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return "too-big";
  const type = req.headers.get("content-type") ?? "";
  if (!req.body || !type.startsWith("multipart/form-data")) return null;
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return "too-big";
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return new Response(all, { headers: { "content-type": type } }).formData().catch(() => null);
}
