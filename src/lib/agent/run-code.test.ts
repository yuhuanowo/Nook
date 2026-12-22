import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { runCode } from "./run-code";

describe("running the companion's code in a sandbox", () => {
  it("computes, prints, reads the files it was given and writes files back", async () => {
    const r = await runCode(
      `const rows = readFile("成績.csv").trim().split("\\n").slice(1).map((l) => l.split(","));
       const avg = rows.reduce((s, r) => s + Number(r[1]), 0) / rows.length;
       console.log("平均", avg);
       writeFile("結果.csv", "科目,分數\\n" + rows.filter((r) => Number(r[1]) < avg).map((r) => r.join(",")).join("\\n"));
       avg`,
      { "成績.csv": "科目,分數\n微積分,72\n英文,88\n物理,65\n" },
    );
    expect(r.ok).toBe(true);
    expect(r.output).toContain("平均 75");
    expect(r.output).toContain("→ 75");
    expect(r.files["結果.csv"]).toBe("科目,分數\n微積分,72\n物理,65");
  });

  it("has nothing of the server: no require, process, fetch, file system or timers", async () => {
    for (const probe of ["require('fs')", "process.env", "fetch('http://127.0.0.1')", "import('fs')", "setTimeout(() => 1, 1)", "readFile('/etc/passwd')"]) {
      const r = await runCode(probe);
      expect(r.ok, probe).toBe(false);
    }
  });

  it("stops an endless loop and a memory hog, and the next run still works", async () => {
    const loop = await runCode("while (true) {}");
    expect(loop.ok).toBe(false);
    expect(loop.error).toMatch(/秒/);
    const hog = await runCode("const a = []; for (;;) a.push(new Array(1e6).fill(1));");
    expect(hog.ok).toBe(false);
    expect((await runCode("1 + 1")).output).toContain("→ 2");
  }, 30_000);
});
