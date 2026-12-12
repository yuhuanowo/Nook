import { describe, expect, it } from "vitest";
import type { Step } from "@/lib/agent/protocol";
import { stepGlyph, stepVerb, toolName } from "./steps";

const step = (name: string): Step => ({ id: name, name, kind: "tool", status: "done" }) as Step;

describe("step labels", () => {
  it("strips the MCP server prefix", () => {
    expect(toolName("mcp__nook__get_tasks")).toBe("get_tasks");
    expect(stepVerb(step("mcp__nook__get_tasks"))).toBe("查任務");
  });
  it("never shows a raw tool id", () => {
    for (const n of ["Read", "Bash", "TodoWrite", "AskUserQuestion", "ToolSearch", "mcp__nook__search_materials", "SomeFutureTool", "mcp__x__brand_new"]) {
      const v = stepVerb(step(n));
      expect(v, n).toMatch(/\p{Script=Han}/u);
      expect(v, n).not.toContain(toolName(n));
      expect(stepGlyph(step(n)), n).toBeTruthy();
    }
  });
});
