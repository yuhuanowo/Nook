import { creds } from "./creds";
import type { AgentErrorCode } from "./protocol";

/**
 * Turn an SDK / gateway failure into something a student can act on. On the student's own key the
 * failure is theirs to fix and says so (with 改用 Nook 提供的 in the UI) — never a quiet switch to Nook's.
 */
export function explainFailure(e: unknown): { message: string; code: AgentErrorCode } {
  const r = explainPlain(e);
  if (creds().source !== "own") return r;
  const text = e instanceof Error ? e.message : String(e);
  const why = /401|403|authentication|invalid.*key|x-api-key|unauthori/i.test(text) ? "金鑰被拒絕了（可能打錯或已失效）" : !creds().key ? "金鑰讀不出來，請重新輸入" : r.message.replace(/。.*$/, "");
  return { code: "own_key", message: `你的金鑰：${why}。可以到設定檢查，或改用 Nook 提供的。` };
}

function explainPlain(e: unknown): { message: string; code: AgentErrorCode } {
  const text = e instanceof Error ? e.message : String(e);
  if (/usage limit|quota|credit balance|rate.?limit|429/i.test(text)) return { code: "quota", message: "這個模型的額度用完了，換一個模型或晚點再試。" };
  if (/model.*(not found|not exist|invalid|unknown)|not_found_error|404/i.test(text)) return { code: "model", message: "這個模型現在不能用，換一個試試。" };
  if (/5\d\d|overloaded|timeout|timed out|ECONN|fetch failed|network/i.test(text)) return { code: "unavailable", message: "這個模型現在連不上，換一個或等一下再試。" };
  return { code: "failed", message: "夥伴這次沒有回完，再試一次看看。" };
}
