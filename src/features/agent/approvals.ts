import type { Approval } from "@/lib/agent/protocol";
import type { StepT } from "./steps";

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

/**
 * The server words an approval's title in Chinese (session.ts needsOk) and the client matches those titles as data; what the
 * student reads is the English from the `companion` catalogue. An unknown title shows as the server sent it.
 */
// i18n: keep-block (matching the server's Chinese titles is the point)
function titleKey(title: string): { key: string; values?: Record<string, string | number> } | null {
  if (title === "讀一個網頁") return { key: "readPage" };
  if (title === "把網頁存成資料來源") return { key: "saveSource" };
  if (title === "上網搜尋") return { key: "search" };
  const move = /^把 (\d+) 項任務移到(.+)$/.exec(title);
  if (move) return { key: "reschedule", values: { count: Number(move[1]), day: move[2] } };
  const add = /^一次加 (\d+) 項任務$/.exec(title);
  if (add) return { key: "addMany", values: { count: Number(add[1]) } };
  const plan = /^(建立|改寫)讀書計畫：([\s\S]*)$/.exec(title);
  if (plan) return { key: plan[1] === "改寫" ? "planRewrite" : "planNew", values: { goal: plan[2] } };
  return null;
}
// }

/** Several requests of one kind read as a plural: "Search the web a few times". */
const MANY: Record<string, string> = { readPage: "readPages", search: "searchMany", saveSource: "saveSources" };

/** The approval's title as the student reads it (sentence case), e.g. "Read a web page". */
export function approvalTitle(title: string, t: StepT, many = false): string {
  const hit = titleKey(title);
  if (!hit) return title;
  const key = many && MANY[hit.key] ? MANY[hit.key] : hit.key;
  const values = hit.values ? { ...hit.values } : undefined;
  // i18n: keep (matches the server's default day name)
  if (values && values.day === "待辦") values.day = t("titles.todoDay");
  return t(`titles.${key}`, values);
}

/** "Read a web page" → "read a web page", for the question "Can I read a web page?". */
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
