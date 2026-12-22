import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { agentDirs } from "@/lib/agent/env";
import type { OcrResult } from "./ocr";

/*
 * The local OCR baseline: Tesseract (tesseract.js, WebAssembly, no system packages) with the
 * Traditional Chinese and English models that ship in node_modules (@tesseract.js-data), so it
 * needs no network and no model. One worker, loaded on first use, serving one page at a time,
 * and closed after five idle minutes (it holds ~300–400 MB while open).
 */

// Traditional Chinese only. With "eng" added second, tesseract failed to load it ("Error opening data file
// ./𕋂֋.traineddata") and read exactly as chi_tra alone; with "eng" first the Chinese got worse (連鎖律 lost
// in the handwriting fixture). chi_tra's own model reads Latin text and formulas well (89% on an English line).
const LANGS = ["chi_tra"];
const IDLE = 5 * 60_000;

type Worker = Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>>;
const g = globalThis as { __nookTess?: { worker: Promise<Worker>; timer?: ReturnType<typeof setTimeout>; queue: Promise<unknown> } };

/**
 * Where a language's model ships. Looked up on disk from the app's folder (node_modules in dev, the traced copy in
 * the standalone build): a bundler-resolved require path can be a virtual one ("[project]/node_modules/…") that
 * isn't a file at all.
 */
function modelFile(lang: string) {
  const rel = path.join("node_modules", "@tesseract.js-data", lang, "4.0.0_best_int", `${lang}.traineddata.gz`);
  const found = [process.cwd(), path.join(process.cwd(), ".next", "standalone")].map((root) => path.join(root, rel)).find((f) => existsSync(f));
  if (!found) throw new Error(`the ${lang} OCR model is missing: expected ${rel} under ${process.cwd()}`);
  return found;
}

/** The traineddata files, gathered into one folder under the agent dir (tesseract.js reads `${langPath}/${lang}.traineddata.gz`). */
function langPath() {
  const dir = path.join(agentDirs().root, "tessdata");
  mkdirSync(dir, { recursive: true });
  for (const lang of LANGS) {
    const dest = path.join(dir, `${lang}.traineddata.gz`);
    if (!existsSync(dest)) copyFileSync(modelFile(lang), dest);
  }
  return dir;
}

function worker(): Promise<Worker> {
  if (!g.__nookTess) {
    const dir = langPath();
    g.__nookTess = {
      worker: import("tesseract.js").then(({ createWorker, OEM }) =>
        createWorker(LANGS, OEM.LSTM_ONLY, { langPath: dir, cachePath: dir, gzip: true, logger: () => {}, errorHandler: (e: unknown) => console.error("[nook] tesseract:", e) }),
      ),
      queue: Promise.resolve(),
    };
    // a worker that failed to start is not kept: the next page tries again instead of failing until a restart
    const mine = g.__nookTess;
    mine.worker.catch(() => {
      if (g.__nookTess === mine) g.__nookTess = undefined;
    });
  }
  const t = g.__nookTess;
  if (t.timer) clearTimeout(t.timer);
  t.timer = setTimeout(() => {
    const w = t.worker;
    g.__nookTess = undefined;
    void w.then((x) => x.terminate()).catch(() => {});
  }, IDLE);
  t.timer.unref?.();
  return t.worker;
}

/** Tesseract spaces out CJK characters ("導 數 的 應 用"); put them back together. Pure, for tests. */
export function tidy(text: string): string {
  const cjk = "\\p{Script=Han}\\p{Script=Bopomofo}，。、：；！？「」『』（）《》—…";
  const join = new RegExp(`(?<=[${cjk}])[ \\t]+(?=[${cjk}])`, "gu");
  return text
    .split("\n")
    .map((l) =>
      l
        .replace(join, "")
        .replace(/[ \t]+/g, " ")
        .trim(),
    )
    .filter((l) => l && !/^[|│_\-—=.,'"`~\s]+$/.test(l))
    .join("\n")
    .trim();
}

/** Read a page image locally. Plain text (no layout or LaTeX); confidence is Tesseract's own. */
export async function localOcr(image: { data: Buffer }): Promise<OcrResult> {
  const w = await worker();
  const t = g.__nookTess!;
  const run = t.queue.then(() => w.recognize(image.data));
  t.queue = run.catch(() => {});
  const r = await run;
  const text = tidy(r.data.text ?? "");
  return { markdown: text, confidence: Math.round(Math.max(0, Math.min(100, r.data.confidence ?? 0))) / 100, kind: text ? "printed" : "blank" };
}
