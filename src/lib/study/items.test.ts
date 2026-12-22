import { describe, expect, it } from "vitest";
import type { QuizQuestion } from "@/lib/db/schema";
import { cleanQuestions, gradeLocal, toMarkdown, type Item } from "./items";

const q = (x: Partial<QuizQuestion> & Pick<QuizQuestion, "type">): QuizQuestion => ({ id: "q", prompt: "題目", explanation: "", answer: 0, ...x }) as QuizQuestion;

describe("cleaning a quiz the model wrote", () => {
  it("keeps sound questions and drops broken ones", () => {
    const out = cleanQuestions([
      q({ id: "a", type: "single", choices: ["1", "2", " "], answer: 1 }),
      q({ id: "b", type: "single", choices: ["only one"], answer: 0 }), // fewer than 2 choices
      q({ id: "c", type: "single", choices: ["x", "y"], answer: 5 }), // answer out of range
      q({ id: "d", type: "multi", choices: ["x", "y", "z"], answer: [2, 0, 2] }),
      q({ id: "e", type: "truefalse", answer: "對" as unknown as boolean }),
      q({ id: "f", type: "short", answer: "" }), // no answer
      q({ id: "g", type: "short", prompt: "  ", answer: "x" }), // no prompt
      q({ id: "a", type: "short", answer: "巴黎" }), // duplicate id
    ]);
    expect(out.map((x) => x.id)).toEqual(["a", "d", "e", "a-4"]);
    expect(out[0]).toMatchObject({ choices: ["1", "2"], answer: 1 });
    expect(out[1].answer).toEqual([0, 2]);
    expect(out[2].answer).toBe(true);
  });
});

describe("grading", () => {
  it("closed questions exactly; short answers that match after normalising", () => {
    expect(gradeLocal(q({ type: "single", choices: ["a", "b"], answer: 1 }), 1)).toBe(true);
    expect(gradeLocal(q({ type: "single", choices: ["a", "b"], answer: 1 }), 0)).toBe(false);
    expect(gradeLocal(q({ type: "multi", choices: ["a", "b", "c"], answer: [0, 2] }), [2, 0])).toBe(true);
    expect(gradeLocal(q({ type: "multi", choices: ["a", "b", "c"], answer: [0, 2] }), [0])).toBe(false);
    expect(gradeLocal(q({ type: "truefalse", answer: false }), false)).toBe(true);
    expect(gradeLocal(q({ type: "short", answer: "f'(x) = 2x" }), "F’(x)=2x")).toBe(null); // different quote: a reader decides
    expect(gradeLocal(q({ type: "short", answer: "巴黎" }), " 巴黎。")).toBe(true);
    expect(gradeLocal(q({ type: "short", answer: "巴黎" }), "")).toBe(false);
    expect(gradeLocal(q({ type: "short", answer: "巴黎" }), "法國首都")).toBe(null);
    expect(gradeLocal(q({ type: "short", answer: "3.14" }), "3.14。")).toBe(true);
    expect(gradeLocal(q({ type: "short", answer: "3.14" }), "314")).toBe(null); // the point is part of the number
    expect(gradeLocal(q({ type: "short", answer: "1, 2" }), "12")).toBe(null);
    expect(gradeLocal(q({ type: "short", answer: "1、2、3" }), "1,2,3")).toBe(true);
    expect(gradeLocal(q({ type: "short", answer: "1000" }), "1,000")).toBe(true);
  });
});

describe("export", () => {
  const base = { id: "i", subjectId: null, sources: [{ name: "講義.pdf", page: 3 }], threadId: null, createdAt: 0, updatedAt: Date.UTC(2026, 11, 13) };
  it("a pack as Markdown with its sources", () => {
    const md = toMarkdown({ ...base, kind: "pack", title: "期中複習包", body: "## 極限\n\n$\\lim_{x\\to 0}$", questions: null } as Item, "微積分");
    expect(md).toMatch(/^# 期中複習包\n\n科目：微積分/);
    expect(md).toContain("$\\lim_{x\\to 0}$");
    expect(md).toContain("資料來源：講義.pdf 第 3 頁");
  });
  it("a quiz with questions first and an answer key after", () => {
    const md = toMarkdown({
      ...base,
      kind: "quiz",
      title: "導數小考",
      body: "",
      questions: [
        q({ id: "a", type: "single", prompt: "x² 的導數", choices: ["x", "2x"], answer: 1, explanation: "冪次法則" }),
        q({ id: "b", type: "truefalse", prompt: "常數的導數是 0", answer: true }),
      ],
    } as Item);
    expect(md.indexOf("1. x² 的導數")).toBeLessThan(md.indexOf("## 答案與解析"));
    expect(md).toContain("   B. 2x");
    expect(md).toContain("1. B　冪次法則");
    expect(md).toContain("2. 對");
  });
});
