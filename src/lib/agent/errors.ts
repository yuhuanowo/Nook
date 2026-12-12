import type { AgentErrorCode } from "./protocol";

/** Turn an SDK / gateway failure into something a student can act on. */
export function explainFailure(e: unknown): { message: string; code: AgentErrorCode } {
  const text = e instanceof Error ? e.message : String(e);
  if (/usage limit|quota|credit balance|rate.?limit|429/i.test(text)) return { code: "quota", message: "這個模型的額度用完了，換一個模型或晚點再試。" };
  if (/model.*(not found|not exist|invalid|unknown)|not_found_error|404/i.test(text)) return { code: "model", message: "這個模型現在不能用，換一個試試。" };
  if (/5\d\d|overloaded|timeout|timed out|ECONN|fetch failed|network/i.test(text)) return { code: "unavailable", message: "這個模型現在連不上，換一個或等一下再試。" };
  return { code: "failed", message: "夥伴這次沒有回完，再試一次看看。" };
}
