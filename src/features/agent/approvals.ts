import type { Approval } from "@/lib/agent/protocol";

export type StoredApproval = Approval & { decision?: "once" | "always" | "deny" };

export type ApprovalItem = { kind: "done"; a: StoredApproval } | { kind: "pending"; tool: string; title: string; canAlways: boolean; list: StoredApproval[] };

const key = (a: StoredApproval) => `${a.tool}\u0000${a.title}`;

/** Pending approvals of the same tool and title (parallel tool calls) become one item; answered ones stay single lines. Order = first appearance. */
export function groupApprovals(all: StoredApproval[]): ApprovalItem[] {
  const out: ApprovalItem[] = [];
  const byTool = new Map<string, Extract<ApprovalItem, { kind: "pending" }>>();
  for (const a of all) {
    if (a.decision) {
      out.push({ kind: "done", a });
      continue;
    }
    const g = byTool.get(key(a));
    if (g) {
      g.list.push(a);
      g.canAlways = g.canAlways && a.canAlways;
    } else {
      const n: Extract<ApprovalItem, { kind: "pending" }> = { kind: "pending", tool: a.tool, title: a.title, canAlways: a.canAlways, list: [a] };
      byTool.set(key(a), n);
      out.push(n);
    }
  }
  return out;
}
