import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";

vi.mock("server-only", () => ({}));
import { makeDocx, makePptx, makeXlsx } from "./make-files";

const unzip = async (b: Buffer) => JSZip.loadAsync(b);

describe("files the companion makes", () => {
  it("Word from Markdown: headings, lists, a table and a formula all land in the document", async () => {
    const b = await makeDocx(
      "第三章 導數",
      "# 第三章 導數\n\n## 3.1 連鎖律\n\n外層導數**乘**內層導數。\n\n- 先求外層\n- 再求內層\n\n1. 第一步\n2. 第二步\n\n| 函數 | 導數 |\n|---|---|\n| sin x | cos x |\n\n$$\\frac{d}{dx}f(g(x)) = f'(g(x))g'(x)$$\n",
    );
    expect(b.subarray(0, 2).toString()).toBe("PK");
    const xml = await (await unzip(b)).file("word/document.xml")!.async("string");
    for (const s of ["3.1 連鎖律", "外層導數", "乘", "先求外層", "第一步", "sin x", "cos x"]) expect(xml, s).toContain(s);
    // the formula is a real Word equation (a fraction), not its LaTeX
    expect(xml).toMatch(/<m:oMath[^>]*>[\s\S]*<m:f>/);
    expect(xml).not.toContain("\\frac");
    expect(xml).toContain("<w:tbl>");
  });

  it("slides: a title slide, then one per item with points, a table and speaker notes", async () => {
    const b = await makePptx("期中複習", [
      { title: "連鎖律", bullets: ["外層乘內層", "  例：sin(x²)"], notes: "先講直覺再講公式" },
      {
        title: "常見導數",
        table: [
          ["函數", "導數"],
          ["eˣ", "eˣ"],
        ],
      },
      { title: "這週讀了多久", chart: { type: "bar", labels: ["一", "二"], series: [{ name: "微積分", values: [90, 45] }], unit: "分" } },
    ]);
    const z = await unzip(b);
    const slides = Object.keys(z.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides).toHaveLength(4);
    // the chart is a real (editable) chart part with its numbers, not a picture
    const charts = Object.keys(z.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f));
    expect(charts).toHaveLength(1);
    expect(await z.file(charts[0])!.async("string")).toContain("<c:v>90</c:v>");
    const all = (await Promise.all(slides.map((f) => z.file(f)!.async("string")))).join("");
    for (const s of ["期中複習", "外層乘內層", "例：sin(x²)", "常見導數", "eˣ"]) expect(all, s).toContain(s);
    const notes = await Promise.all(
      Object.keys(z.files)
        .filter((f) => /notesSlide\d+\.xml$/.test(f))
        .map((f) => z.file(f)!.async("string")),
    );
    expect(notes.join("")).toContain("先講直覺再講公式");
  });

  it("spreadsheets: a bold, frozen header and numbers kept as numbers", async () => {
    const b = await makeXlsx([
      {
        name: "讀書時數",
        columns: ["日期", "科目", "分鐘"],
        rows: [
          ["12/14", "微積分", 90],
          ["12/15", "英文", 45],
        ],
      },
    ]);
    const z = await unzip(b);
    const sheet = await z.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet).toContain("<v>90</v>");
    expect(sheet).toMatch(/ySplit="1"/);
    const strings = await z.file("xl/sharedStrings.xml")!.async("string");
    for (const s of ["日期", "微積分", "英文"]) expect(strings).toContain(s);
  });
});
