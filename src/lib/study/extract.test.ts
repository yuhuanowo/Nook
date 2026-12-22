import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chunk, kindOf, needsOcr, readDoc, readPdf, readSlides } from "./extract";
import { cosine } from "./embed";

const F = (n: string) => readFileSync(`tests/fixtures/study/${n}`);

describe("reading materials", () => {
  it("knows file kinds", () => {
    expect(kindOf("講義.PDF", "")).toBe("pdf");
    expect(kindOf("a.pptx", "")).toBe("slides");
    expect(kindOf("a.docx", "")).toBe("doc");
    expect(kindOf("p.heic", "")).toBe("image");
    expect(kindOf("lecture.m4a", "audio/mp4")).toBe("audio");
    expect(kindOf("a.exe", "application/octet-stream")).toBeNull();
  });
  it("uses a PDF's text layer and keeps pages", async () => {
    const pages = await readPdf(F("text-notes.pdf"));
    expect(pages).toHaveLength(2);
    expect(pages[1].text).toContain("連鎖律");
    expect(pages.every((p) => !p.image)).toBe(true);
  });
  it("renders a scanned page for the vision model", async () => {
    const [p] = await readPdf(F("scanned-page.pdf"));
    expect(p.text).toBe("");
    expect(p.image?.mime).toBe("image/jpeg");
    expect(p.image!.data.length).toBeLessThan(1_000_000);
  });
  it("treats a garbled text layer as a scan", () => {
    expect(needsOcr("第一章 \0限\n\0限描述函\0在某一\0附近的\0\0。定\0：\0 x \0近 a \0")).toBe(true);
    expect(needsOcr("導數是瞬間變化率，也是切線斜率。乘法規則：(fg)' = f'g + fg'。連鎖律：(f(g(x)))' = f'(g(x)) g'(x)。")).toBe(false);
  });
  it("reads slides with their titles, bullets and speaker notes", async () => {
    const pages = await readSlides(F("slides.pptx"));
    expect(pages.map((p) => p.page)).toEqual([1, 2]);
    expect(pages[0].text).toMatch(/^## 細胞的構造\n- 細胞膜/);
    expect(pages[1].text).toContain("講者備註：提醒學生");
  });
  it("reads Word documents with headings", async () => {
    const [p] = await readDoc(F("notes.docx"));
    expect(p.text).toMatch(/^## 英文作文常用轉折詞/);
    expect(p.text).toContain("Moreover");
  });
  it("cuts long text on paragraph boundaries", () => {
    const parts = chunk(Array.from({ length: 10 }, (_, i) => `第${i}段：${"字".repeat(200)}`).join("\n\n"));
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every((p) => p.length <= 1100)).toBe(true);
  });
  it("cosine", () => {
    expect(cosine([1, 0], [1, 0])).toBe(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([], [1])).toBe(0);
  });
});
