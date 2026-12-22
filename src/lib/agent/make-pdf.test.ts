import { describe, expect, it, vi } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";

vi.mock("server-only", () => ({}));
import { makePdf } from "./make-pdf";

describe("PDFs the companion makes", () => {
  it("lays out Chinese, lists, tables and formulas on A4 with page numbers, and the text stays text", async () => {
    const md =
      "# 第三章 導數\n\n外層導數**乘**內層導數，記成 $f'(g(x))\\,g'(x)$。\n\n- 先求外層\n- 再求內層\n\n| 函數 | 導數 |\n|---|---|\n| sin x | cos x |\n\n$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n\n" +
      "長文換頁。".repeat(600);
    const b = await makePdf("第三章 導數", md);
    expect(b.subarray(0, 5).toString()).toBe("%PDF-");
    // the Chinese font is in it (a subset), not left to the reader's machine
    expect(b.toString("latin1")).toMatch(/\/FontName \/[A-Z]{6}\+NotoSansTC/);
    const pdf = await getDocumentProxy(new Uint8Array(b));
    expect(pdf.numPages).toBeGreaterThan(1);
    const { text } = await extractText(pdf, { mergePages: false });
    const first = (text as string[])[0].replace(/\s+/g, "");
    for (const s of ["第三章導數", "外層導數", "乘", "內層導數", "先求外層", "再求內層", "函數", "導數", "sinx", "cosx"]) expect(first, s).toContain(s);
    expect((text as string[]).at(-1)).toContain(`${pdf.numPages} / ${pdf.numPages}`);
  });

  it("puts the pictures the text names in, and keeps the caption of one that is missing", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const seen: string[] = [];
    const picture = async (u: string) => (seen.push(u), u === "/a" ? png : null);
    const b = await makePdf("圖", "看這個電路：\n\n![原電路](/a)\n\n![不見的圖](/b)", { picture });
    expect(seen).toEqual(["/a", "/b"]);
    expect(b.toString("latin1")).toContain("/Subtype /Image");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(b)), { mergePages: true });
    for (const s of ["看這個電路", "原電路", "不見的圖"]) expect((text as string).replace(/\s+/g, "")).toContain(s);
  });

  it("a formula it can't read stays as its source instead of failing the file", async () => {
    const b = await makePdf("壞公式", "看這個 $\\frac{1}{$ 還是能做。");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(b)), { mergePages: true });
    expect((text as string).replace(/\s+/g, "")).toContain("還是能做");
  });
});
