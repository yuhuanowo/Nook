import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPdf, toJpeg } from "./extract";
import { localOcr, tidy } from "./local-ocr";

const F = (n: string) => readFileSync(`tests/fixtures/study/${n}`);

describe("local OCR (Tesseract)", () => {
  it("joins spaced-out CJK and drops rule lines", () => {
    expect(tidy("第 三 章 導 數 的 應 用\n|\n|\n若 f(x) > 0, 則 f 遞 增")).toBe("第三章導數的應用\n若 f(x) > 0, 則 f 遞增");
  });

  // honest baseline: printed text reads well, formulas and tables lose their structure, handwriting is rough
  it("reads a printed scan", async () => {
    const [p] = await readPdf(F("scanned-page.pdf"));
    const r = await localOcr(p.image!);
    for (const w of ["第三章", "導數的應用", "極值與單調性", "臨界點", "例題"]) expect(r.markdown).toContain(w);
    expect(r.confidence).toBeGreaterThan(0.5);
  }, 120_000);

  it("reads handwriting, roughly", async () => {
    const r = await localOcr({ data: await toJpeg(F("handwritten.jpg")) });
    for (const w of ["重複直到", "第一到第三章", "連鎖律"]) expect(r.markdown).toContain(w);
  }, 120_000);
});
