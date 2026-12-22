import "server-only";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImportedXmlComponent,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import ExcelJS from "exceljs";
import katex from "katex";
import { mml2omml } from "mathml2omml";
import PptxGenJS from "pptxgenjs";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { mathFromMarkdown } from "mdast-util-math";
import { math } from "micromark-extension-math";
import type { Root, RootContent, PhrasingContent, ListItem } from "mdast";

/*
 * Real files for the companion to hand over (Cowork makes Word, slides and spreadsheets; so does this): built in
 * Node from what the model writes (Markdown, a slide list, rows), no shell and no code from the model run.
 * Fonts are named, not embedded: Word, PowerPoint, Keynote and LibreOffice show Chinese with their own.
 */

const CJK = "Microsoft JhengHei";

/* ------------------------------ Word (.docx) from Markdown ------------------------------ */

/** A formula as a real Word equation (LaTeX → MathML by KaTeX → Office Math); its LaTeX if that fails. */
function equation(tex: string): ParagraphChild {
  try {
    const mml = katex.renderToString(tex, { output: "mathml", throwOnError: true });
    const math = /<math[\s\S]*<\/math>/.exec(mml)?.[0].replace(/<annotation[\s\S]*?<\/annotation>/, "");
    if (!math) throw new Error("no MathML");
    const omml = mml2omml(math);
    // written as the <m:oMath> itself, which Word takes inside a paragraph like a run
    return ImportedXmlComponent.fromXmlString(omml) as unknown as ParagraphChild;
  } catch {
    return new TextRun({ text: tex, font: "Cambria Math", italics: true });
  }
}

function runs(nodes: PhrasingContent[], style: { bold?: boolean; italics?: boolean; code?: boolean } = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const n of nodes) {
    if (n.type === "text") out.push(new TextRun({ text: n.value, bold: style.bold, italics: style.italics, font: style.code ? "Consolas" : CJK }));
    else if (n.type === "strong") out.push(...runs(n.children, { ...style, bold: true }));
    else if (n.type === "emphasis") out.push(...runs(n.children, { ...style, italics: true }));
    else if (n.type === "delete") out.push(...runs(n.children, style));
    else if (n.type === "inlineCode") out.push(new TextRun({ text: n.value, font: "Consolas" }));
    else if (n.type === "inlineMath") out.push(equation(n.value));
    else if (n.type === "link") out.push(...runs(n.children, style), new TextRun({ text: ` (${n.url})`, font: CJK, color: "666666" }));
    else if (n.type === "break") out.push(new TextRun({ text: "", break: 1 }));
    else if ("children" in n) out.push(...runs((n as { children: PhrasingContent[] }).children, style));
    else if ("value" in n) out.push(new TextRun({ text: String((n as { value: unknown }).value), font: CJK }));
  }
  return out;
}

const HEADING = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

const QUOTE = { indent: { left: 480 }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: "BBBBBB", space: 8 } } };
// A4 with 1-inch margins, in twentieths of a point: tables are sized in this, not in percent (which some readers ignore)
const TEXT_WIDTH = 9026;

function blocks(nodes: RootContent[], depth = 0, quote = false): (Paragraph | Table)[] {
  const q = quote ? QUOTE : {};
  const out: (Paragraph | Table)[] = [];
  for (const n of nodes) {
    switch (n.type) {
      case "heading":
        out.push(new Paragraph({ heading: HEADING[n.depth - 1], children: runs(n.children), spacing: { before: 240, after: 120 } }));
        break;
      case "paragraph":
        out.push(new Paragraph({ children: runs(n.children), spacing: { after: 120 }, ...q }));
        break;
      case "list":
        for (const item of n.children as ListItem[])
          item.children.forEach((c, i) => {
            if (c.type === "paragraph")
              out.push(
                new Paragraph({
                  children: [...(item.checked != null ? [new TextRun({ text: item.checked ? "☑ " : "☐ ", font: CJK })] : []), ...runs(c.children)],
                  ...(i === 0 ? (n.ordered ? { numbering: { reference: "ordered", level: Math.min(depth, 2) } } : { bullet: { level: Math.min(depth, 2) } }) : { indent: { left: 720 * (depth + 1) } }),
                }),
              );
            else out.push(...blocks([c], depth + 1, quote));
          });
        break;
      case "blockquote":
        out.push(...blocks(n.children, depth, true));
        break;
      case "code":
        for (const line of n.value.split("\n"))
          out.push(new Paragraph({ children: [new TextRun({ text: line || " ", font: "Consolas", size: 20 })], shading: { type: ShadingType.CLEAR, fill: "F2F2F2", color: "auto" } }));
        break;
      case "math":
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [equation(n.value)], spacing: { before: 120, after: 120 } }));
        break;
      case "table":
        const cols = Math.max(1, ...n.children.map((r) => r.children.length));
        const colWidth = Math.floor(TEXT_WIDTH / cols);
        out.push(
          new Table({
            width: { size: colWidth * cols, type: WidthType.DXA },
            columnWidths: Array(cols).fill(colWidth),
            rows: n.children.map(
              (row, r) =>
                new TableRow({
                  tableHeader: r === 0,
                  children: row.children.map(
                    (cell) =>
                      new TableCell({
                        width: { size: colWidth, type: WidthType.DXA },
                        margins: { top: 60, bottom: 60, left: 100, right: 100 },
                        children: [new Paragraph({ children: r === 0 ? runs(cell.children, { bold: true }) : runs(cell.children) })],
                        ...(r === 0 ? { shading: { type: ShadingType.CLEAR, fill: "EDEDED", color: "auto" } } : {}),
                      }),
                  ),
                }),
            ),
          }),
          new Paragraph({ children: [] }),
        );
        break;
      case "thematicBreak":
        out.push(new Paragraph({ children: [], border: { bottom: { style: "single", size: 6, color: "BBBBBB", space: 1 } } }));
        break;
      default:
        if ("children" in n) out.push(...blocks((n as { children: RootContent[] }).children, depth));
    }
  }
  return out;
}

export function parseMarkdown(md: string): Root {
  return fromMarkdown(md, { extensions: [gfm(), math()], mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()] });
}

/** A Word document from Markdown (headings, paragraphs, lists, tables, quotes, code, formulas as LaTeX). */
export async function makeDocx(title: string, markdown: string): Promise<Buffer> {
  const tree = parseMarkdown(markdown);
  const startsWithTitle = tree.children[0]?.type === "heading" && tree.children[0].depth === 1;
  const doc = new Document({
    title,
    creator: "Nook",
    styles: { default: { document: { run: { font: CJK, size: 24 } } } },
    numbering: {
      config: [
        {
          reference: "ordered",
          levels: [0, 1, 2].map((level) => ({
            level,
            format: LevelFormat.DECIMAL,
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [{ children: [...(startsWithTitle ? [] : [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title, font: CJK })] })]), ...blocks(tree.children)] }],
  });
  return Packer.toBuffer(doc);
}

/* ------------------------------ slides (.pptx) ------------------------------ */

export interface Slide {
  title: string;
  /** the points, one line each; a line starting with two spaces is one level in */
  bullets?: string[];
  /** a small table under the title */
  table?: string[][];
  /** a chart (native, editable in PowerPoint): one or more series over the same labels */
  chart?: { type: "bar" | "line" | "pie"; labels: string[]; series: { name: string; values: number[] }[]; unit?: string };
  /** what to say (the speaker notes) */
  notes?: string;
}

/** A simple, clean deck: a title slide, then one slide per item (title, points or a table, speaker notes). */
export async function makePptx(title: string, slides: Slide[], subtitle = ""): Promise<Buffer> {
  const p = new PptxGenJS();
  p.layout = "LAYOUT_WIDE";
  p.title = title;
  p.author = "Nook";
  const font = CJK;
  const cover = p.addSlide();
  cover.background = { color: "1F2430" };
  cover.addText(title, { x: 0.8, y: 2.4, w: 11.7, h: 1.4, fontFace: font, fontSize: 40, bold: true, color: "FFFFFF" });
  if (subtitle) cover.addText(subtitle, { x: 0.8, y: 3.9, w: 11.7, h: 0.8, fontFace: font, fontSize: 20, color: "C9CED8" });
  for (const s of slides) {
    const sl = p.addSlide();
    sl.addText(s.title, { x: 0.6, y: 0.35, w: 12.1, h: 0.9, fontFace: font, fontSize: 30, bold: true, color: "1F2430" });
    if (s.chart?.labels.length && s.chart.series.length) {
      const c = s.chart;
      sl.addChart(
        c.type,
        (c.type === "pie" ? c.series.slice(0, 1) : c.series).map((x) => ({ name: x.name, labels: c.labels, values: c.labels.map((_, i) => x.values[i] ?? 0) })),
        {
          x: 0.8,
          y: 1.5,
          w: 11.7,
          h: 5.4,
          barDir: "col",
          showLegend: c.series.length > 1 || c.type === "pie",
          legendPos: "b",
          legendFontFace: font,
          catAxisLabelFontFace: font,
          valAxisLabelFontFace: font,
          showValue: c.type !== "line",
          dataLabelFormatCode: c.unit ? `0"${c.unit.replace(/"/g, "")}"` : "General",
          showPercent: c.type === "pie",
          chartColors: ["4C7EF3", "F2A93B", "3BB273", "E15554", "7768AE", "2BB0C1"],
        },
      );
    } else if (s.table?.length)
      sl.addTable(
        s.table.map((row, r) => row.map((cell) => ({ text: cell, options: { bold: r === 0, fill: r === 0 ? { color: "EDEDED" } : undefined } }))),
        { x: 0.6, y: 1.5, w: 12.1, fontFace: font, fontSize: 16, border: { type: "solid", color: "BBBBBB", pt: 0.75 } },
      );
    else if (s.bullets?.length)
      sl.addText(
        s.bullets.map((b) => ({ text: b.trim(), options: { bullet: true, indentLevel: b.startsWith("  ") ? 1 : 0, breakLine: true } })),
        { x: 0.8, y: 1.5, w: 11.7, h: 5.4, fontFace: font, fontSize: 22, color: "2B2F38", valign: "top", paraSpaceAfter: 8 },
      );
    if (s.notes) sl.addNotes(s.notes);
  }
  return (await p.write({ outputType: "nodebuffer" })) as Buffer;
}

/* ------------------------------ spreadsheets (.xlsx) ------------------------------ */

export interface Sheet {
  name: string;
  columns: string[];
  rows: (string | number | boolean | null)[][];
}

/** A workbook: a header row in bold, frozen, columns sized to their content, numbers kept as numbers. */
export async function makeXlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Nook";
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet");
    ws.addRow(s.columns).font = { bold: true };
    for (const r of s.rows) ws.addRow(r);
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.columns.forEach((c, i) => {
      const longest = Math.max(String(s.columns[i] ?? "").length, ...s.rows.map((r) => String(r[i] ?? "").length));
      c.width = Math.min(60, Math.max(8, longest * 1.6 + 2));
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
