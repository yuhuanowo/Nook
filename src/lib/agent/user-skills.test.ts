import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/server", () => ({ getServerDb: () => null }));
import { readSkillUpload, SkillError } from "./user-skills";

const md = (front: string, body = "照這個做。") => `---\n${front}\n---\n${body}\n`;
const enc = (s: string) => new TextEncoder().encode(s);
const zip = async (files: Record<string, string | Uint8Array>) => {
  const z = new JSZip();
  for (const [p, c] of Object.entries(files)) z.file(p, c);
  return z.generateAsync({ type: "uint8array" });
};
const code = async (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e) => (e instanceof SkillError ? e.code : String(e)),
  );

const front = (name: string, more = "") => md(`name: ${name}\ndescription: x${more}`);

describe("a person's own skills, uploaded", () => {
  it("a SKILL.md, or a command's own file named by it", async () => {
    expect(await readSkillUpload("SKILL.md", enc(front("flashcards")))).toMatchObject([{ name: "flashcards", description: "x" }]);
    expect(await readSkillUpload("fix-issue.md", enc("修好 $ARGUMENTS"))).toMatchObject([{ name: "fix-issue", description: "修好 $ARGUMENTS" }]);
    expect(await code(readSkillUpload("SKILL.md", enc("沒有名字也沒有資料夾")))).toBe("name");
    expect(await code(readSkillUpload("SKILL.md", enc("---\nname: a\n---\n")))).toBe("format");
    expect(await code(readSkillUpload("SKILL.md", new Uint8Array([0xff, 0xfe, 0x00])))).toBe("notText");
  });

  it("a folder, zipped or as .skill: named by the folder when it doesn't say, fonts and pictures kept whole", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]);
    const [one, ...rest] = await readSkillUpload(
      "x.skill",
      await zip({ "flashcards/SKILL.md": "把重點做成卡片。", "flashcards/examples/範例.md": "Q", "flashcards/assets/logo.png": png, "__MACOSX/flashcards/._SKILL.md": "junk" }),
    );
    expect(rest).toEqual([]);
    expect(one.name).toBe("flashcards");
    expect(Object.keys(one.files).sort()).toEqual(["SKILL.md", "assets/logo.png", "examples/範例.md"]);
    expect(Buffer.from(one.files["assets/logo.png"].split(",")[1], "base64")).toEqual(Buffer.from(png));
    expect((await readSkillUpload("top.zip", await zip({ "SKILL.md": "做這個" })))[0].name).toBe("top");
  });

  it("a repository or a plugin with several, wherever they are; a SKILL.md inside a skill is its own file", async () => {
    const many = await readSkillUpload(
      "repo-main.zip",
      await zip({
        "repo-main/README.md": "r",
        "repo-main/skills/a/SKILL.md": front("a"),
        "repo-main/skills/a/templates/SKILL.md": "範本",
        "repo-main/skills/b/SKILL.md": front("b"),
        "repo-main/.claude/settings.json": "{}",
      }),
    );
    expect(many.map((s) => s.name).sort()).toEqual(["a", "b"]);
    expect(Object.keys(many.find((s) => s.name === "a")!.files).sort()).toEqual(["SKILL.md", "templates/SKILL.md"]);
    expect((await readSkillUpload("p.zip", await zip({ "p/commands/deploy.md": "上線", "p/commands/test.md": "測試" }))).map((s) => s.name).sort()).toEqual(["deploy", "test"]);
  });

  it("takes a real skill folder: scripts, styles, a licence, dozens of files", async () => {
    const files: Record<string, string> = { "h/SKILL.md": front("handout"), "h/LICENSE": "MIT", "h/assets/a.css": "p{}", "h/scripts/build.mjs": "1", "h/pyproject.toml": "a=1" };
    for (let i = 0; i < 40; i++) files[`h/scripts/s${i}.py`] = "x = 1";
    expect(Object.keys((await readSkillUpload("h.zip", await zip(files)))[0].files)).toHaveLength(45);
  });

  it("says what is wrong with the rest", async () => {
    expect(await code(readSkillUpload("s.zip", await zip({ "README.md": "hi" })))).toBe("format");
    expect(await code(readSkillUpload("s.zip", enc("not a zip")))).toBe("format");
    expect(await code(readSkillUpload("s.md", new Uint8Array(9 * 1024 * 1024).fill(65)))).toBe("size");
  });
});
