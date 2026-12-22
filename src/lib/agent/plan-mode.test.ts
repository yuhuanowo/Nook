import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { planSafe } from "./session";
import { PAGE_TOOL_NAMES, PAGE_TOOLS } from "./tool-specs";

const N = "mcp__nook__";

describe("只給建議 (plan mode) lets through only what reads", () => {
  it("refuses the file tools that write, every page tool that changes the page, and the server tools that save", () => {
    for (const t of ["Write", "Edit", "NotebookEdit", "Bash"]) expect(planSafe(t), t).toBe(false);
    for (const n of PAGE_TOOL_NAMES) expect(planSafe(N + n), n).toBe("reads" in PAGE_TOOLS[n]);
    for (const n of ["remember", "save_plan", "save_note", "save_pack", "make_quiz", "save_source", "set_followup", "make_docx", "make_pdf", "run_code", "make_pptx", "make_xlsx", "add_tasks"])
      expect(planSafe(N + n), n).toBe(false);
  });

  it("keeps looking, reading, searching and asking", () => {
    for (const t of ["Read", "Glob", "Grep", "WebFetch", "AskUserQuestion", "Agent", "Skill", N + "read_material", N + "search_materials", N + "recall"]) expect(planSafe(t), t).toBe(true);
  });
});
