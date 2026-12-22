import JSZip from "jszip";

/*
 * Reading study materials into text, page by page. Everything here is local and cheap; pages
 * that hold no text (a scan, a photo) are returned as images for the vision model (ocr.ts).
 */

export type Kind = "pdf" | "slides" | "doc" | "image" | "audio" | "text";

/** 25 MB a file, 300 MB a student. */
export const MAX_FILE = 25 * 1024 * 1024;
export const MAX_TOTAL = 300 * 1024 * 1024;
/** A page with fewer characters than this is treated as a scan. */
const SCANNED_BELOW = 40;
/** Pages read by the vision model per file (cost guard). */
const MAX_OCR_PAGES = 60;

export function kindOf(name: string, mime: string): Kind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (ext === "pptx" || mime.includes("presentationml")) return "slides";
  if (ext === "docx" || mime.includes("wordprocessingml")) return "doc";
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "heic", "gif"].includes(ext)) return "image";
  if (mime.startsWith("audio/") || ["mp3", "m4a", "wav", "webm", "ogg", "aac"].includes(ext)) return "audio";
  if (mime.startsWith("text/") || ["txt", "md", "markdown", "csv"].includes(ext)) return "text";
  return null;
}

export interface Page {
  page: number;
  text: string;
  /** set when the page has no usable text: a PNG/JPEG of it for the vision model */
  image?: { data: Buffer; mime: string };
}

const canvasImport = () => import("@napi-rs/canvas");

/** PDF: the text layer per page; pages without one are rendered (2×) for OCR. */
export async function readPdf(bytes: Buffer, opts: { render?: boolean } = {}): Promise<Page[]> {
  const { getDocumentProxy, extractText, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: false });
  const pages: Page[] = [];
  let rendered = 0;
  for (let i = 0; i < text.length; i++) {
    const t = clean(text[i] ?? "");
    const p: Page = { page: i + 1, text: t };
    if (needsOcr(t) && opts.render !== false && rendered < MAX_OCR_PAGES) {
      const png = (await renderPageAsImage(pdf, i + 1, { canvasImport, scale: 2 })) as unknown as ArrayBuffer;
      p.image = { data: await toJpeg(Buffer.from(png)), mime: "image/jpeg" };
      p.text = "";
      rendered++;
    }
    pages.push(p);
  }
  return pages;
}

/** No usable text layer: almost empty, or mostly unmapped glyphs (a font without ToUnicode reads as \0 / U+FFFD). */
export function needsOcr(text: string): boolean {
  const t = text.replace(/\s/g, "");
  if (t.length < SCANNED_BELOW) return true;
  const bad = (t.match(/[\u0000\uFFFD□]/g) ?? []).length;
  return bad / t.length > 0.05;
}

/** Page renders are big PNGs; the vision model reads a JPEG just as well at a tenth of the size. */
export async function toJpeg(data: Buffer, maxSide = 2000, quality = 85): Promise<Buffer> {
  const { createCanvas, loadImage } = await canvasImport();
  const img = await loadImage(data);
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = createCanvas(Math.round(img.width * k), Math.round(img.height * k));
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toBuffer("image/jpeg", quality);
}

/** PPTX: each slide's text in order, then its speaker notes. */
export async function readSlides(bytes: Buffer): Promise<Page[]> {
  const zip = await JSZip.loadAsync(bytes);
  const num = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => num(a) - num(b));
  const pages: Page[] = [];
  for (const name of slides) {
    const n = num(name);
    const xml = await zip.file(name)!.async("string");
    const lines = paragraphs(xml);
    // notes are linked from the slide's rels; the usual name is notesSlide<n>.xml
    const rels = await zip.file(`ppt/slides/_rels/slide${n}.xml.rels`)?.async("string");
    const notesPath = rels?.match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/)?.[1];
    const notesXml = notesPath ? await zip.file(`ppt/notesSlides/${notesPath}`)?.async("string") : undefined;
    const notes = notesXml ? paragraphs(notesXml).filter((l) => !/^\d+$/.test(l)) : [];
    const [title, ...rest] = lines;
    const text = [title ? `## ${title}` : "", ...rest.map((l) => `- ${l}`), notes.length ? `\n> 講者備註：${notes.join(" ")}` : ""].filter(Boolean).join("\n");
    pages.push({ page: n, text });
  }
  return pages;
}

/** DOCX: the document's text with headings marked, cut into ~3000-character "pages". */
export async function readDoc(bytes: Buffer): Promise<Page[]> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
  const out: string[] = [];
  for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []) {
    const t = decode((p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((r) => r.replace(/<[^>]+>/g, "")).join(""));
    if (!t.trim()) continue;
    const h = p.match(/<w:pStyle w:val="(?:Heading|標題)\s?(\d)"/i);
    out.push(h ? `${"#".repeat(Math.min(3, Number(h[1]) + 1))} ${t}` : p.includes("<w:numPr>") ? `- ${t}` : t);
  }
  return paginate(out.join("\n\n"));
}

export const readText = (bytes: Buffer): Page[] => paginate(clean(bytes.toString("utf8")));

function paginate(text: string, size = 3000): Page[] {
  const pages: Page[] = [];
  let cur = "";
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length > size) {
      pages.push({ page: pages.length + 1, text: cur.trim() });
      cur = "";
    }
    cur += para + "\n\n";
  }
  if (cur.trim()) pages.push({ page: pages.length + 1, text: cur.trim() });
  return pages;
}

function paragraphs(xml: string): string[] {
  return (xml.match(/<a:p>[\s\S]*?<\/a:p>|<a:p [\s\S]*?<\/a:p>/g) ?? [])
    .map((p) => decode((p.match(/<a:t>([^<]*)<\/a:t>/g) ?? []).map((r) => r.replace(/<[^>]+>/g, "")).join("")).trim())
    .filter(Boolean);
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

const clean = (s: string) =>
  s
    // a glyph with no Unicode mapping comes out as NUL, which Postgres text can't hold
    .replace(/\u0000/g, "□")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Cut a page into pieces for search: paragraph boundaries, ~700 characters each. */
export function chunk(text: string, size = 700): string[] {
  const out: string[] = [];
  let cur = "";
  for (const para of text.split(/\n{2,}|\n(?=#|- )/)) {
    const p = para.trim();
    if (!p) continue;
    if (p.length > size * 1.5) {
      if (cur) out.push(cur.trim());
      cur = "";
      for (let i = 0; i < p.length; i += size) out.push(p.slice(i, i + size));
      continue;
    }
    if (cur && cur.length + p.length > size) {
      out.push(cur.trim());
      cur = "";
    }
    cur += p + "\n";
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
