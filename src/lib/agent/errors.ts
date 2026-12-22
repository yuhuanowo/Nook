import { apiMessage } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";
import { creds } from "./creds";
import type { AgentErrorCode } from "./protocol";

/**
 * Turn an SDK / gateway failure into something a student can act on, in the request's language. On the student's own key the
 * failure is theirs to fix and says so (with the switch to Nook's key in the UI) — never a quiet switch to Nook's.
 */
export function explainFailure(e: unknown, lang: Lang): { message: string; code: AgentErrorCode } {
  const code = plainCode(e);
  if (creds().source !== "own") return { code, message: apiMessage(lang, `agent.err.${code}`) };
  const text = e instanceof Error ? e.message : String(e);
  const why = /401|403|authentication|invalid.*key|x-api-key|unauthori/i.test(text)
    ? apiMessage(lang, "agent.why.rejected")
    : !creds().key
      ? apiMessage(lang, "agent.why.unreadable")
      : apiMessage(lang, `agent.why.${code}`);
  return { code: "own_key", message: apiMessage(lang, "agent.ownKey", { why }) };
}

/** The kind of failure, from the text the SDK or the gateway gave. */
export function plainCode(e: unknown): "quota" | "model" | "unavailable" | "failed" {
  const text = e instanceof Error ? e.message : String(e);
  if (/usage limit|quota|credit balance|rate.?limit|429/i.test(text)) return "quota";
  if (/model.*(not found|not exist|invalid|unknown)|not_found_error|404/i.test(text)) return "model";
  if (/5\d\d|overloaded|timeout|timed out|ECONN|fetch failed|network/i.test(text)) return "unavailable";
  return "failed";
}
