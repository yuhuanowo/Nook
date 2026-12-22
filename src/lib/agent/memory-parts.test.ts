import { describe, expect, it, vi } from "vitest";
import { dayAt, parseDistill, parseLocalTime } from "./distill";
import { parseJsonLoose } from "./fast";
import { searchTerms } from "./memory";
import { addProgress, planStatus, type Plan } from "./plans";
import { buildContext, nowNote, shareNote } from "./prompt";
import { providerWebSearch, searchFailed } from "./search";

describe("distillation output", () => {
  const good = {
    summary: "排了期中考計畫",
    mood: "有點焦慮",
    title: "期中考計畫",
    facts: [{ key: "期中考", value: "微積分 12/17", kind: "fact" }],
    forget: [],
    followups: [{ why: "問第 5 章", at: "2026-12-14 21:00" }],
  };
  it("reads JSON wrapped in fences or prose", () => {
    expect(parseDistill("```json\n" + JSON.stringify(good) + "\n```")).toMatchObject({ summary: "排了期中考計畫" });
    expect(parseDistill(`好的：${JSON.stringify(good)} 以上。`)?.facts[0].key).toBe("期中考");
  });
  it("fills defaults and coerces an unknown kind to fact", () => {
    expect(parseDistill(JSON.stringify({ summary: "x", facts: [{ key: "k", value: "v", kind: "weird" }] }))).toEqual({
      summary: "x",
      mood: "",
      facts: [{ key: "k", value: "v", kind: "fact" }],
      forget: [],
      followups: [],
    });
  });
  it("rejects what doesn't fit", () => {
    expect(parseDistill("沒有 JSON")).toBeNull();
    expect(parseDistill(JSON.stringify({ mood: "x" }))).toBeNull();
  });
  it("finds the first complete object even with braces inside strings", () => {
    expect(parseJsonLoose('x {"a":"{not}","b":{"c":1}} y {"d":2}')).toEqual({ a: "{not}", b: { c: 1 } });
  });
});

describe("times at the student's offset", () => {
  it("turns a local time into an instant and back to a day", () => {
    const at = parseLocalTime("2026-12-14 21:00", 480)!;
    expect(new Date(at).toISOString()).toBe("2026-12-14T13:00:00.000Z");
    expect(dayAt(at, 480)).toBe("2026-12-14");
    expect(parseLocalTime("明天", 480)).toBeNull();
    expect(parseLocalTime(null, 480)).toBeNull();
  });
});

describe("recall search terms", () => {
  it("cuts CJK into 2-character pieces and keeps latin words", () => {
    expect(searchTerms("微積分期中")).toEqual(["微積", "積分", "分期", "期中"]);
    expect(searchTerms("Unit 7 英文")).toEqual(["unit", "英文"]);
  });
});

describe("plans", () => {
  const plan: Plan = {
    goal: "微積分期中",
    until: "2026-12-17",
    days: [
      { day: "2026-12-12", items: [{ subject: "微積分", minutes: 60 }] },
      {
        day: "2026-12-13",
        items: [
          { subject: "微積分", minutes: 90 },
          { subject: "英文", minutes: 30 },
        ],
      },
    ],
    progress: { "2026-12-12|微積分": 40 },
    createdAt: 0,
    updatedAt: 0,
  };
  it("reports today's items and what earlier days left undone", () => {
    const s = planStatus(plan, "2026-12-13");
    expect(s.behind).toEqual([{ day: "2026-12-12", subject: "微積分", missing: 20 }]);
    expect(s.today.map((t) => t.subject)).toEqual(["微積分", "英文"]);
    expect(s.planned).toBe(180);
    expect(s.done).toBe(40);
  });
  it("adds progress", () => {
    expect(addProgress(plan, "2026-12-12", "微積分", 20)["2026-12-12|微積分"]).toBe(60);
  });
});

describe("context blocks", () => {
  it("builds the session-start context and the per-message now note", () => {
    const ctx = buildContext({
      profile: [{ key: "科系", value: "資工一", kind: "fact", updatedAt: 0 }],
      episodes: [{ id: "e", day: "2026-12-11", summary: "排了計畫", mood: "", createdAt: 0 }],
      plan: null,
    });
    expect(ctx).toContain("[fact] 科系：資工一");
    expect(ctx).toContain("2026-12-11：排了計畫");
    const n = nowNote({ now: "x", tz: 480, page: "home", scene: "s", timer: { phase: "focus", status: "idle", remainingMin: 25 } }, ["tasks"], [{ why: "問第 5 章" }]);
    expect(n).toContain("沒有讓你看：考試、專注紀錄與筆記、房間");
    expect(n).toContain("問第 5 章");
    expect(shareNote(["tasks", "exams", "sessions", "room"])).toBe("");
  });
});

describe("the provider's web search, learned on use", () => {
  it("only an explicit 'no web_search' failure counts, and then the model is remembered as without", () => {
    vi.stubEnv("NOOK_PROVIDER_WEB_SEARCH", "");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.example.com");
    expect(providerWebSearch("qwen4")).toBe("maybe");
    expect(searchFailed("qwen4", "rate limited")).toBe(false);
    expect(searchFailed("qwen4", "max_tokens too small")).toBe(false);
    expect(providerWebSearch("qwen4")).toBe("maybe");
    expect(searchFailed("qwen4", 'API Error: 400 {"error":"Provider \'yuhuanstudio\' does not support feature: web_search"}')).toBe(true);
    expect(providerWebSearch("qwen4")).toBe(false);
    expect(providerWebSearch("glm-5")).toBe("maybe");
    vi.unstubAllEnvs();
  });

  it("is known without asking for Anthropic's API, and by env", () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://api.anthropic.com");
    expect(providerWebSearch("claude-sonnet-5-5")).toBe(true);
    vi.stubEnv("NOOK_PROVIDER_WEB_SEARCH", "0");
    expect(providerWebSearch("claude-sonnet-5-5")).toBe(false);
    vi.unstubAllEnvs();
  });
});
