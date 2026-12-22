import { describe, expect, it } from "vitest";
import { parseSkill, readSlash, skillForCli, skillName, skillSlug } from "./skill-md";

const md = (front: string, body = "照這個做。") => `---\n${front}\n---\n${body}\n`;

describe("reading a SKILL.md as Claude Code does", () => {
  it("every field, in the ways people write them", () => {
    const s = parseSkill(
      md(
        'name: fix-issue\ndescription: >\n  第一行\n  第二行\nwhen_to_use: 說「修」時\nargument-hint: "[issue] [branch]"\narguments: issue branch\ndisable-model-invocation: yes\nuser-invocable: "off"\neffort: HIGH\ncontext: fork\nagent: Explore\ndisallowed-tools: WebFetch, Bash',
      ),
    )!;
    expect(s).toMatchObject({
      name: "fix-issue",
      description: "第一行 第二行",
      whenToUse: "說「修」時",
      argumentHint: "[issue] [branch]",
      arguments: ["issue", "branch"],
      auto: false,
      manual: false,
      effort: "high",
      fork: true,
      agent: "Explore",
      disallowedTools: ["WebFetch", "Bash"],
    });
  });

  it("nothing is required: the folder's name, the first line, no front matter, YAML that isn't", () => {
    expect(parseSkill("# 做閃卡\n\n把重點做成卡片。", "flashcards")).toMatchObject({ name: "flashcards", description: "做閃卡", auto: true, manual: true });
    expect(parseSkill(md("description: Use when: the user says so: now", "x"), "a")).toMatchObject({ name: "a", description: "Use when: the user says so: now" });
    expect(parseSkill(md("argument-hint: [章節] [長度]\narguments: [chapter, length]\ndescription: >\n  一\n  二\ndisable-model-invocation: true"), "a")).toMatchObject({
      argumentHint: "[章節] [長度]",
      arguments: ["chapter", "length"],
      description: "一 二",
      auto: false,
    });
    expect(parseSkill(md("name: 整理筆記\ndescription: x"))).toMatchObject({ name: "整理筆記" });
    expect(parseSkill(md("argument-hint: [主題]\ndescription: x"), "a")!.argumentHint).toBe("[主題]");
    expect(parseSkill(md("name: ok", ""))).toBeNull();
    expect(parseSkill("x")).toBeNull();
    expect(skillName("Flash Cards")).toBe("Flash-Cards");
    expect(skillName("../etc")).toBeNull();
  });

  it("the CLI gets what describes a skill, and nothing that would act on this server", () => {
    const out = skillForCli(
      parseSkill(
        md(
          'name: 整理\ndescription: "a: b"\nmodel: opus\nallowed-tools: Bash, WebFetch\nshell: bash\ncontext: fork\nagent: code-reviewer\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: "id"',
          "看 !`git log -3` 再做。\n\n```!\nls\n```\n用 `a!b` 不動",
        ),
      )!,
      ["general-purpose", "tutor"],
    );
    for (const k of ["hooks", "allowed-tools", "model", "shell", "command: "]) expect(out.split("---")[1]).not.toContain(k);
    expect(out).toContain("context: fork");
    expect(out).toContain("agent: general-purpose");
    expect(out).not.toMatch(/!`|```!/);
    expect(out).toContain("`git log -3`");
    expect(out).toContain("`a!b` 不動");
    expect(parseSkill(out)).toMatchObject({ name: "整理", description: "a: b", fork: true });
    expect(skillSlug("整理")).toMatch(/^s-[0-9a-f]{10}$/);
    expect(skillSlug("fix-issue")).toBe("fix-issue");
  });
});

describe("/name in a message", () => {
  const own = [
    { name: "handout-remake", ref: "mine:handout-remake" },
    { name: "整理筆記", ref: "mine:s-1234567890" },
    { name: "review", ref: "mine:review" },
  ];
  it("starts the skill, with the rest as its arguments; one's own before Nook's", () => {
    expect(readSlash("/handout-remake 只做第 8 頁", own)).toEqual({ text: "/mine:handout-remake 只做第 8 頁", skill: "handout-remake", also: [] });
    expect(readSlash("/整理筆記", own).text).toBe("/mine:s-1234567890");
    expect(readSlash("/review", own).text).toBe("/mine:review");
    expect(readSlash("/nook:review", own).text).toBe("/nook:review");
    expect(readSlash("/考我 導數", own)).toMatchObject({ text: "/nook:quiz 導數", skill: "考我" });
    expect(readSlash("/mine:handout-remake x", own).text).toBe("/mine:handout-remake x");
  });
  it("stacks several, and takes one named in the middle as allowed", () => {
    expect(readSlash("/整理筆記 /考我 第三章", own)).toEqual({ text: "/mine:s-1234567890 第三章", skill: "整理筆記", also: [{ name: "考我", ref: "nook:quiz", args: "第三章" }] });
    expect(readSlash("看完再 /考我 三題", own)).toEqual({ text: "看完再 /考我 三題", also: [{ name: "考我", ref: "nook:quiz", args: "" }] });
  });
  it("leaves everything else as it is", () => {
    for (const t of ["/foo bar", "1/2 等於 0.5", "看 https://a.test/review", "/", "你好"]) expect(readSlash(t, own)).toEqual({ text: t, also: [] });
  });
});
