import { describe, expect, it } from "vitest";
import { groupApprovals, type StoredApproval } from "./approvals";

const ap = (id: string, tool: string, extra: Partial<StoredApproval> = {}): StoredApproval => ({ id, tool, title: tool, canAlways: true, ...extra });

describe("groupApprovals", () => {
  it("merges pending approvals of the same tool into one, in order", () => {
    const g = groupApprovals([ap("1", "WebSearch"), ap("2", "Plan"), ap("3", "WebSearch")]);
    expect(g.map((x) => (x.kind === "pending" ? x.list.map((a) => a.id).join("+") : "done"))).toEqual(["1+3", "2"]);
  });
  it("keeps answered ones separate and never merges them into a pending card", () => {
    const g = groupApprovals([ap("1", "WebSearch", { decision: "once" }), ap("2", "WebSearch"), ap("3", "WebSearch")]);
    expect(g.map((x) => x.kind)).toEqual(["done", "pending"]);
    expect(g[1].kind === "pending" && g[1].list).toHaveLength(2);
  });
  it("offers always only when every request allows it", () => {
    const g = groupApprovals([ap("1", "WebSearch"), ap("2", "WebSearch", { canAlways: false })]);
    expect(g[0].kind === "pending" && g[0].canAlways).toBe(false);
  });
});
