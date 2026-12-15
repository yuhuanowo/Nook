import { describe, expect, it } from "vitest";
import { code, localizeFile, localizeJob, parseCode, studyText } from "./codes";

const HAN = /[\p{Script=Han}]/u;

describe("study display codes", () => {
  it("round-trips keys and params, numbers back as numbers, names untouched", () => {
    const c = code("stepOcrPage", { page: 3 });
    expect(parseCode(c)).toEqual({ key: "stepOcrPage", params: { page: 3 } });
    expect(parseCode(code("ingestTitle", { name: "2024 a&b?.pdf" }))?.params).toEqual({ name: "2024 a&b?.pdf" });
    expect(parseCode(code("ingestTitle", { name: "007" }))?.params.name).toBe("007");
  });
  it("words a code per language", () => {
    expect(studyText("en", code("stepOcrPage", { page: 3 }))).toBe("Recognize page 3");
    expect(studyText("zh-TW", code("stepOcrPage", { page: 3 }))).toBe("辨識第 3 頁");
    expect(studyText("en", code("ocrLocalRate", { pct: 87 }))).toContain("87%");
    expect(studyText("en", code("indexSemantic", { count: 1 }))).toBe("1 chunk · semantic search");
    expect(studyText("en", code("detailPages", { pages: 12 }))).toBe("12 pages");
  });
  it("English output of every code has no Han", () => {
    const cases = [
      code("ingestTitle", { name: "notes.pdf" }),
      code("stepRead"),
      code("stepOcrImage"),
      code("stepIndex"),
      code("stepSave"),
      code("stepReadFile", { name: "a.pdf" }),
      code("stepWritePack"),
      code("stepWriteNote"),
      code("stepWriteQuiz"),
      code("detailMixed", { text: 2, scans: 3 }),
      code("ocrFailed"),
      code("ocrPrinted", { pct: 90 }),
      code("ocrHandwritten", { pct: 50 }),
      code("ocrMixed", { pct: 50 }),
      code("ocrLocal", { pct: 50 }),
      code("ocrLocalSilent", { pct: 50 }),
      code("unread", { count: 2 }),
      code("noText"),
      code("cantRead", { reason: "bad zip" }),
      code("cantReadFormat"),
      code("readFailed", { reason: "x" }),
      code("readFailedPlain"),
      code("stopped"),
      code("restarted"),
      code("noFiles"),
      code("noOutputPack"),
      code("jobDoneQuiz", { count: 2, title: "Midterm" }),
      code("quizNotFound"),
      code("gradeManual"),
      code("mistakeQuizTitle", { count: 4 }),
      code("mistakeQuizIntro"),
      code("pageUnreachable"),
      code("pageStatus", { status: 404 }),
      code("pageTooBig"),
      code("pageEmpty"),
      code("cantKeep"),
    ];
    for (const c of cases) {
      const out = studyText("en", c);
      expect(out, c).not.toMatch(HAN);
      expect(out, c).not.toMatch(/^@/);
    }
  });
  it("old rows with Chinese text, file names and unknown codes pass through", () => {
    expect(studyText("en", "讀取文字")).toBe("讀取文字");
    expect(studyText("en", "@mail.pdf")).toBe("@mail.pdf");
    expect(studyText("en", "@noSuchKey")).toBe("@noSuchKey");
    expect(studyText("en", null)).toBeNull();
    const job = localizeJob("en", {
      title: code("ingestTitle", { name: "n.pdf" }),
      error: "伺服器重新啟動",
      steps: [
        { label: code("stepRead"), state: "done", detail: "3 頁" },
        { label: "讀取文字", state: "pending" },
      ],
    });
    expect(job.title).toBe('Reading "n.pdf"');
    expect(job.error).toBe("伺服器重新啟動");
    expect(job.steps.map((s) => s.label)).toEqual(["Read text", "讀取文字"]);
    expect(job.steps[0].detail).toBe("3 頁");
    expect(localizeFile("en", { error: code("noText") }).error).toBe("No readable text was found in this file");
  });
});
