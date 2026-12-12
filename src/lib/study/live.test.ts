import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPdf, toJpeg } from "./extract";

/*
 * Against the real gateway: OCR of a scanned page and a handwritten photo, and embeddings.
 * Runs only with NOOK_LIVE=1 and a key (set -a && . ./.env.local && NOOK_LIVE=1 pnpm vitest run src/lib/study/live.test.ts).
 */
const live = process.env.NOOK_LIVE === "1" && !!process.env.ANTHROPIC_API_KEY;
const F = (n: string) => readFileSync(`tests/fixtures/study/${n}`);

const MODEL = process.env.NOOK_OCR_MODEL || process.env.NOOK_AGENT_MODEL || "qwen4-35b-a3b";

describe.skipIf(!live)("live gateway", () => {
  it("the vision check passes for the chat model", async () => {
    const { visionWorks } = await import("@/lib/agent/roles");
    expect((await visionWorks(MODEL)).ok).toBe(true);
  }, 60_000);

  it("reads a scanned page: headings, list, formula, table", async () => {
    const { ocrPage } = await import("./ocr");
    const [p] = await readPdf(F("scanned-page.pdf"));
    const r = await ocrPage(p.image!, { model: MODEL });
    expect(r.markdown).toMatch(/^#\s*第三章/m);
    expect(r.markdown).toMatch(/^##?#?\s*3\.1/m);
    expect(r.markdown).toMatch(/^[-*]\s.*遞增/m);
    expect(r.markdown).toMatch(/\\lim/);
    expect(r.markdown).toMatch(/\|\s*函數\s*\|\s*導數\s*\|/);
    expect(r.markdown).toMatch(/\\cos/);
    expect(r.confidence).toBeGreaterThan(0.6);
  }, 120_000);

  it("reads handwriting", async () => {
    const { ocrPage } = await import("./ocr");
    const r = await ocrPage({ data: await toJpeg(F("handwritten.jpg")), mime: "image/jpeg" }, { model: MODEL });
    expect(r.kind).toMatch(/handwritten|mixed/);
    for (const w of ["牛頓法", "收斂", "期中考", "連鎖律"]) expect(r.markdown).toContain(w);
    expect(r.markdown).toMatch(/x_\{?0\}?/);
  }, 120_000);

  it("embeds, and similar meaning scores higher", async () => {
    const { embed, cosine } = await import("./embed");
    const v = await embed(["導數是瞬間變化率", "微分描述函數變化得多快", "光合作用在葉綠體進行"]);
    expect(v).not.toBeNull();
    expect(v!.vectors[0].length).toBeGreaterThan(100);
    expect(cosine(v!.vectors[0], v!.vectors[1])).toBeGreaterThan(cosine(v!.vectors[0], v!.vectors[2]));
  }, 60_000);
});
