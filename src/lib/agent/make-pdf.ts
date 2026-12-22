import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import SVGtoPDF from "svg-to-pdfkit";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import type { Image, ListItem, PhrasingContent, RootContent, Table as MdTable } from "mdast";
import { parseMarkdown } from "./make-files";

/*
 * A PDF from Markdown, made on the server (the companion's make_pdf): A4, Noto Sans TC (bundled under
 * server-assets/fonts, OFL; nothing is fetched, the text never leaves the server), and formulas drawn as vectors by
 * MathJax, inline with the text. Lines are laid out here: Chinese breaks between any two characters, other text
 * between words, a formula is a box in the line.
 */

const FONTS = path.join(/* turbopackIgnore: true */ process.cwd(), "server-assets", "fonts");
const REGULAR = path.join(/* turbopackIgnore: true */ FONTS, "NotoSansTC-Regular.ttf");
const BOLD = path.join(/* turbopackIgnore: true */ FONTS, "NotoSansTC-Bold.ttf");

const PAGE = { w: 595.28, h: 841.89, margin: 56 };
const BODY = 11;
const INK = "#1f2430";
const MUTED = "#5b6270";
const RULE = "#c8ccd4";
// MathJax's "ex" is 0.442 em; a little over that, so its smaller-looking Computer Modern sits level with Noto Sans
const EX = 0.49;
// Noto Sans TC's ascent (of the em), where the baseline sits under the top of a line
const ASCENT = 0.88;

/* ---------------- formulas ---------------- */

let tex: ((latex: string, display: boolean) => { svg: string; w: number; h: number; depth: number } | null) | null = null;
function formula(latex: string, display: boolean, size: number) {
  if (!tex) {
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const doc = mathjax.document("", { InputJax: new TeX({ packages: AllPackages }), OutputJax: new SVG({ fontCache: "none" }) });
    tex = (s, d) => {
      try {
        const node = doc.convert(s, { display: d });
        const svg = adaptor.innerHTML(node);
        if (/data-mjx-error|merror/.test(svg)) return null;
        const ex = (attr: string) => Number(new RegExp(`${attr}="([\\d.]+)ex"`).exec(svg)?.[1] ?? 0);
        const depth = Number(/vertical-align:\s*(-?[\d.]+)ex/.exec(svg)?.[1] ?? 0);
        return { svg, w: ex("width"), h: ex("height"), depth: -depth };
      } catch {
        return null;
      }
    };
  }
  const r = tex(latex, display);
  if (!r) return null;
  const k = EX * size;
  const w = r.w * k;
  const h = r.h * k;
  // its size on the <svg> itself, unitless (svg-to-pdfkit takes that as points; "pt" it scales by 4/3): the drawing
  // goes by these, not by the size it is asked for
  const svg = r.svg.replace(/(<svg[^>]*?)\swidth="[^"]*"/, `$1 width="${w}"`).replace(/(<svg[^>]*?)\sheight="[^"]*"/, `$1 height="${h}"`);
  return { svg, w, h, depth: r.depth * k };
}

/* ---------------- inline layout ---------------- */

interface Style {
  size: number;
  bold?: boolean;
  color?: string;
  mono?: boolean;
}
type Piece = { kind: "text"; text: string; style: Style } | { kind: "math"; svg: string; w: number; h: number; depth: number } | { kind: "break" };
interface Unit {
  piece: Piece;
  w: number;
}
interface Line {
  units: Unit[];
  ascent: number;
  descent: number;
}

function pieces(nodes: PhrasingContent[], style: Style, out: Piece[] = []): Piece[] {
  for (const n of nodes) {
    if (n.type === "text") out.push({ kind: "text", text: n.value.replace(/\s*\n\s*/g, " "), style });
    else if (n.type === "strong") pieces(n.children, { ...style, bold: true }, out);
    else if (n.type === "emphasis" || n.type === "delete") pieces(n.children, { ...style, color: style.color ?? INK }, out);
    else if (n.type === "inlineCode") out.push({ kind: "text", text: n.value, style: { ...style, mono: true, color: "#9a3412" } });
    else if (n.type === "inlineMath") {
      const f = formula(n.value, false, style.size);
      out.push(f ? { kind: "math", ...f } : { kind: "text", text: n.value, style: { ...style, color: MUTED } });
    } else if (n.type === "link") {
      pieces(n.children, { ...style, color: "#2f5fb3" }, out);
      if (!n.children.some((c) => c.type === "text" && c.value === n.url)) out.push({ kind: "text", text: ` (${n.url})`, style: { ...style, size: style.size * 0.85, color: MUTED } });
    } else if (n.type === "break") out.push({ kind: "break" });
    else if ("children" in n) pieces((n as { children: PhrasingContent[] }).children, style, out);
    else if ("value" in n) out.push({ kind: "text", text: String((n as { value: unknown }).value), style });
  }
  return out;
}

/** Pieces as the smallest bits a line may break between. */
function units(doc: PDFKit.PDFDocument, ps: Piece[]): Unit[] {
  const out: Unit[] = [];
  for (const p of ps) {
    if (p.kind !== "text") {
      out.push({ piece: p, w: p.kind === "math" ? p.w : 0 });
      continue;
    }
    setFont(doc, p.style);
    // a CJK character alone; a word with the spaces after it
    for (const m of p.text.matchAll(/[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+\s*|\s+/g)) {
      const text = m[0];
      out.push({ piece: { kind: "text", text, style: p.style }, w: doc.widthOfString(text) });
    }
  }
  return out;
}

function setFont(doc: PDFKit.PDFDocument, s: Style) {
  doc.font(s.bold ? BOLD : REGULAR).fontSize(s.mono ? s.size * 0.92 : s.size);
}

/** Break into lines no wider than `width`; a word longer than a line is cut where it must be. */
function layout(doc: PDFKit.PDFDocument, ps: Piece[], width: number, lead = 1.55): Line[] {
  const lines: Line[] = [];
  let cur: Unit[] = [];
  let used = 0;
  const close = () => {
    // trailing spaces don't count
    while (cur.length && cur.at(-1)!.piece.kind === "text" && !(cur.at(-1)!.piece as { text: string }).text.trim()) cur.pop();
    let ascent = 0;
    let descent = 0;
    for (const u of cur) {
      if (u.piece.kind === "math") {
        ascent = Math.max(ascent, u.piece.h - u.piece.depth);
        descent = Math.max(descent, u.piece.depth);
      } else if (u.piece.kind === "text") {
        ascent = Math.max(ascent, u.piece.style.size * ASCENT);
        descent = Math.max(descent, u.piece.style.size * (lead - ASCENT));
      }
    }
    if (!cur.length) ascent = BODY * ASCENT;
    lines.push({ units: cur, ascent: Math.max(ascent, BODY * 0.6), descent: Math.max(descent, BODY * (lead - 1)) });
    cur = [];
    used = 0;
  };
  for (const u of units(doc, ps)) {
    if (u.piece.kind === "break") {
      close();
      continue;
    }
    const isSpace = u.piece.kind === "text" && !u.piece.text.trim();
    if (isSpace && !cur.length) continue;
    // CJK punctuation that must not start a line stays with the line before
    const noStart = u.piece.kind === "text" && /^[，。、；：！？）」』〉》】,.;:!?)\]]/.test(u.piece.text);
    if (used + u.w > width && cur.length && !(noStart && used + u.w <= width + u.w)) close();
    if (u.w > width && u.piece.kind === "text") {
      // a long run with no break (a URL): cut it by characters
      setFont(doc, u.piece.style);
      let part = "";
      for (const ch of u.piece.text) {
        if (doc.widthOfString(part + ch) > width - used && part) {
          cur.push({ piece: { ...u.piece, text: part }, w: doc.widthOfString(part) });
          close();
          part = "";
        }
        part += ch;
      }
      if (part) {
        const w = doc.widthOfString(part);
        cur.push({ piece: { ...u.piece, text: part }, w });
        used += w;
      }
      continue;
    }
    cur.push(u);
    used += u.w;
  }
  if (cur.length) close();
  return lines;
}

const height = (lines: Line[]) => lines.reduce((n, l) => n + l.ascent + l.descent, 0);

/* ---------------- the document ---------------- */

class Writer {
  y = PAGE.margin;
  constructor(
    readonly doc: PDFKit.PDFDocument,
    /** the pictures the text names, read before the layout starts */
    readonly pictures: Map<string, Buffer> = new Map(),
  ) {}
  get bottom() {
    return PAGE.h - PAGE.margin - 18;
  }
  get width() {
    return PAGE.w - PAGE.margin * 2;
  }
  /** Room for `h` more points on this page, or a new page. */
  need(h: number) {
    if (this.y + h > this.bottom && this.y > PAGE.margin) {
      this.doc.addPage();
      this.y = PAGE.margin;
    }
  }
  space(h: number) {
    this.y = Math.min(this.y + h, this.bottom);
  }
  /** Draw laid-out lines at x, breaking pages between lines; returns the y where each page's part began. */
  lines(lines: Line[], x: number, opts: { align?: "left" | "center"; width?: number; onPage?: (from: number, to: number) => void } = {}) {
    let from = this.y;
    for (const l of lines) {
      const h = l.ascent + l.descent;
      if (this.y + h > this.bottom && this.y > PAGE.margin) {
        opts.onPage?.(from, this.y);
        this.doc.addPage();
        this.y = PAGE.margin;
        from = this.y;
      }
      const base = this.y + l.ascent;
      const lineW = l.units.reduce((n, u) => n + u.w, 0);
      let cx = opts.align === "center" ? x + ((opts.width ?? this.width) - lineW) / 2 : x;
      for (const u of l.units) {
        const p = u.piece;
        if (p.kind === "text") {
          setFont(this.doc, p.style);
          this.doc.fillColor(p.style.color ?? INK).text(p.text, cx, base - p.style.size * ASCENT * (p.style.mono ? 0.92 : 1), { lineBreak: false });
        } else if (p.kind === "math") {
          SVGtoPDF(this.doc, p.svg, cx, base - (p.h - p.depth), { width: p.w, height: p.h, assumePt: true });
        }
        cx += u.w;
      }
      this.y += h;
    }
    opts.onPage?.(from, this.y);
  }
}

function block(w: Writer, n: RootContent, x: number, width: number, depth = 0) {
  const doc = w.doc;
  switch (n.type) {
    case "heading": {
      const size = [21, 16.5, 14, 12.5, 12, 11.5][n.depth - 1];
      const lines = layout(doc, pieces(n.children, { size, bold: true }), width, 1.35);
      w.space(n.depth === 1 ? 6 : 12);
      // a heading never ends a page alone
      w.need(height(lines) + BODY * 3);
      w.lines(lines, x);
      if (n.depth <= 2) {
        doc
          .moveTo(x, w.y + 2)
          .lineTo(x + width, w.y + 2)
          .lineWidth(n.depth === 1 ? 1 : 0.5)
          .strokeColor(RULE)
          .stroke();
        w.space(8);
      } else w.space(4);
      return;
    }
    case "paragraph": {
      // a paragraph that is only a formula ($$…$$ on one line): displayed, centred, as in a book
      const only = n.children.filter((c) => !(c.type === "text" && !c.value.trim()));
      if (only.length === 1 && only[0].type === "inlineMath") return block(w, { type: "math", value: only[0].value }, x, width, depth);
      const text = n.children.filter((c) => c.type !== "image");
      if (text.some((c) => !(c.type === "text" && !c.value.trim()))) {
        w.lines(layout(doc, pieces(text, { size: BODY }), width), x);
        w.space(6);
      }
      for (const c of n.children) if (c.type === "image") figure(w, c, x, width);
      return;
    }
    case "math": {
      const f = formula(n.value, true, BODY + 1);
      if (!f) {
        w.lines(layout(doc, [{ kind: "text", text: n.value, style: { size: BODY, mono: true, color: MUTED } }], width), x);
      } else {
        const scale = Math.min(1, width / f.w);
        w.space(4);
        w.need(f.h * scale);
        SVGtoPDF(doc, f.svg, x + (width - f.w * scale) / 2, w.y, { width: f.w * scale, height: f.h * scale, assumePt: true });
        w.y += f.h * scale;
      }
      w.space(10);
      return;
    }
    case "list": {
      let i = n.start ?? 1;
      for (const item of n.children as ListItem[]) {
        const mark = item.checked != null ? (item.checked ? "☑" : "☐") : n.ordered ? `${i}.` : depth % 2 ? "◦" : "•";
        const indent = 18;
        item.children.forEach((c, k) => {
          if (k === 0 && c.type === "paragraph") {
            const lines = layout(doc, pieces(c.children, { size: BODY }), width - indent);
            w.need(lines[0] ? lines[0].ascent + lines[0].descent : BODY);
            const first = w.y + (lines[0]?.ascent ?? BODY * ASCENT);
            doc
              .font(REGULAR)
              .fontSize(BODY)
              .fillColor(MUTED)
              .text(mark, x, first - BODY * ASCENT, { lineBreak: false, width: indent - 4 });
            w.lines(lines, x + indent);
            w.space(2);
          } else block(w, c, x + indent, width - indent, depth + 1);
        });
        i++;
      }
      w.space(4);
      return;
    }
    case "blockquote": {
      const top = w.y;
      for (const c of n.children) block(w, c, x + 14, width - 14, depth);
      doc
        .moveTo(x + 3, top + 2)
        .lineTo(x + 3, w.y - 6)
        .lineWidth(2.5)
        .strokeColor(RULE)
        .stroke();
      return;
    }
    case "code": {
      const lines = n.value.split("\n").flatMap((line) => layout(doc, [{ kind: "text", text: line || " ", style: { size: BODY - 1.5, mono: true, color: INK } }], width - 16, 1.4));
      w.space(2);
      w.need(Math.min(height(lines), 60) + 12);
      w.y += 6;
      w.lines(lines, x + 8, {
        onPage: (from, to) => {
          doc.save();
          doc
            .rect(x, from - 6, width, to - from + 12)
            .fillOpacity(0.06)
            .fill("#1f2430");
          doc.restore();
        },
      });
      w.space(14);
      return;
    }
    case "table":
      table(w, n, x, width);
      return;
    case "thematicBreak":
      w.space(6);
      doc
        .moveTo(x, w.y)
        .lineTo(x + width, w.y)
        .lineWidth(0.5)
        .strokeColor(RULE)
        .stroke();
      w.space(10);
      return;
    case "html":
      return;
    default:
      if ("children" in n) for (const c of (n as { children: RootContent[] }).children) block(w, c, x, width, depth);
  }
}

/** A picture, centred, no taller than a third of the page, with its caption; one that can't be shown leaves its caption. */
function figure(w: Writer, n: Image, x: number, width: number) {
  const caption = n.alt ? layout(w.doc, [{ kind: "text", text: n.alt, style: { size: BODY - 1.5, color: MUTED } }], width, 1.35) : [];
  const bytes = w.pictures.get(n.url);
  let drawn = false;
  if (bytes)
    try {
      const img = (w.doc as unknown as { openImage(b: Buffer): { width: number; height: number } }).openImage(bytes);
      const k = Math.min((width * 0.8) / img.width, 260 / img.height, 1);
      const [iw, ih] = [img.width * k, img.height * k];
      w.space(4);
      w.need(ih + height(caption) + 8);
      w.doc.image(bytes, x + (width - iw) / 2, w.y, { width: iw, height: ih });
      w.y += ih + 4;
      drawn = true;
    } catch {
      // not a picture pdfkit can read
    }
  if (caption.length) w.lines(caption, x, { align: drawn ? "center" : "left", width });
  w.space(8);
}

function table(w: Writer, n: MdTable, x: number, width: number) {
  const doc = w.doc;
  const cols = Math.max(1, ...n.children.map((r) => r.children.length));
  const pad = 5;
  // columns share the width by how much they hold (at least a fair share's half)
  const want = Array.from({ length: cols }, (_, c) =>
    Math.max(
      ...n.children.map((r) => {
        const cell = r.children[c];
        return cell ? units(doc, pieces(cell.children, { size: BODY - 1 })).reduce((s, u) => s + u.w, 0) : 0;
      }),
      20,
    ),
  );
  const total = want.reduce((a, b) => a + b, 0);
  const min = width / cols / 2;
  let colW = want.map((v) => Math.max(min, (v / total) * width));
  const sum = colW.reduce((a, b) => a + b, 0);
  colW = colW.map((v) => (v / sum) * width);
  w.space(2);
  n.children.forEach((row, r) => {
    const cells = Array.from({ length: cols }, (_, c) => layout(doc, pieces(row.children[c]?.children ?? [], { size: BODY - 1, bold: r === 0 }), colW[c] - pad * 2, 1.4));
    const h = Math.max(...cells.map(height)) + pad * 2;
    w.need(h);
    const top = w.y;
    if (r === 0) doc.rect(x, top, width, h).fillOpacity(0.07).fill("#1f2430").fillOpacity(1);
    let cx = x;
    cells.forEach((lines, c) => {
      w.y = top + pad;
      w.lines(lines, cx + pad);
      cx += colW[c];
    });
    doc.lineWidth(0.6).strokeColor(RULE).fillOpacity(1);
    doc.rect(x, top, width, h).stroke();
    cx = x;
    for (let c = 0; c < cols - 1; c++) {
      cx += colW[c];
      doc
        .moveTo(cx, top)
        .lineTo(cx, top + h)
        .stroke();
    }
    w.y = top + h;
  });
  w.space(10);
}

function imagesIn(n: { type: string; url?: string; children?: unknown[] }): string[] {
  const here = n.type === "image" && n.url ? [n.url] : [];
  return [...new Set([...here, ...(n.children ?? []).flatMap((c) => imagesIn(c as { type: string }))])];
}

/** A PDF of Markdown (headings, paragraphs, lists, quotes, code, tables, formulas), with page numbers. */
export async function makePdf(title: string, markdown: string, opts: { picture?: (url: string) => Promise<Buffer | null> } = {}): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: PAGE.margin,
    bufferPages: true,
    compress: process.env.NOOK_PDF_DEBUG !== "1",
    info: { Title: title, Creator: "Nook", Producer: "Nook" },
    autoFirstPage: true,
  });
  doc.registerFont(REGULAR, REGULAR);
  doc.registerFont(BOLD, BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const tree = parseMarkdown(markdown);
  const pictures = new Map<string, Buffer>();
  if (opts.picture)
    for (const url of imagesIn(tree).slice(0, 80)) {
      const b = await opts.picture(url).catch(() => null);
      if (b) pictures.set(url, b);
    }
  const w = new Writer(doc, pictures);
  if (!(tree.children[0]?.type === "heading" && tree.children[0].depth === 1)) block(w, { type: "heading", depth: 1, children: [{ type: "text", value: title }] }, PAGE.margin, w.width);
  for (const n of tree.children) block(w, n, PAGE.margin, w.width);
  // page numbers, at the foot of each page
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // drawn in the bottom margin: with the margin in force pdfkit would take it for overflow and add a page
    doc.page.margins.bottom = 0;
    doc
      .font(REGULAR)
      .fontSize(8.5)
      .fillColor(MUTED)
      .text(`${i + 1} / ${range.count}`, PAGE.margin, PAGE.h - PAGE.margin + 14, { width: PAGE.w - PAGE.margin * 2, align: "center", lineBreak: false });
  }
  doc.end();
  return done;
}
