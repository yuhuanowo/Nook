import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import type { Step } from "@/lib/agent/protocol";
import { MESSAGES } from "@/i18n/messages";
import { stepDoing, stepGlyph, stepVerb, toolName, type StepT } from "./steps";

const t = createTranslator({ locale: "en", messages: MESSAGES.en, namespace: "companion", onError: () => {} }) as unknown as StepT;
const step = (name: string): Step => ({ id: name, name, kind: "tool", status: "done" }) as Step;

describe("step labels", () => {
  it("strips the MCP server prefix", () => {
    expect(toolName("mcp__nook__get_tasks")).toBe("get_tasks");
    expect(stepVerb(step("mcp__nook__get_tasks"), t)).toBe("Checked tasks");
    expect(stepDoing(step("mcp__nook__get_tasks"), t)).toBe("Checking tasks…");
  });
  it("never shows a raw tool id, and reads English in English", () => {
    for (const n of ["Read", "Bash", "TodoWrite", "AskUserQuestion", "ToolSearch", "mcp__nook__search_materials", "SomeFutureTool", "mcp__x__brand_new"]) {
      const v = stepVerb(step(n), t);
      expect(v, n).not.toMatch(/\p{Script=Han}/u);
      expect(v, n).not.toBe(toolName(n));
      expect(v, n).not.toMatch(/_|__|mcp/);
      expect(stepGlyph(step(n)), n).toBeTruthy();
    }
  });
});
