import type { MomentKind } from "./protocol";

/*
 * Whether the companion may speak up now. Rules only (no model): the fast model
 * is asked afterwards, and may still choose to stay silent.
 */

export type NudgeLevel = "quiet" | "sometimes" | "often";
export const NUDGE_LEVELS: NudgeLevel[] = ["quiet", "sometimes", "often"];

export const NUDGE_GAP_MS = 30 * 60_000;
export const DAILY_CAP: Record<NudgeLevel, number> = { quiet: 0, sometimes: 4, often: 10 };

/** Moments worth a word at each level. 偶爾 keeps to the ones that matter; 常常 also checks in on breaks and plan steps. */
const MOMENTS: Record<NudgeLevel, readonly MomentKind[]> = {
  quiet: [],
  sometimes: ["session_done", "first_open", "evening_review", "exam_no_plan", "streak_risk", "followup"],
  often: ["session_done", "first_open", "evening_review", "exam_no_plan", "streak_risk", "followup", "break_over", "plan_task_done"],
};

export interface GateInput {
  level: NudgeLevel;
  moment: MomentKind;
  now: number;
  /** the student's local hour (0–23) */
  hour: number;
  /** typing in the companion right now */
  typing: boolean;
  /** a focus session is running */
  focusRunning: boolean;
  /** the last nudge shown (any device), null = none today */
  lastAt: number | null;
  /** nudges shown today */
  today: number;
  /** a follow-up the student asked for at this time: night is no reason to skip it */
  asked?: boolean;
}

export type GateResult = { ok: true } | { ok: false; reason: "level" | "moment" | "typing" | "focus" | "night" | "gap" | "cap" };

export function gate(i: GateInput): GateResult {
  if (i.level === "quiet") return { ok: false, reason: "level" };
  if (!MOMENTS[i.level].includes(i.moment)) return { ok: false, reason: "moment" };
  if (i.typing) return { ok: false, reason: "typing" };
  if (i.focusRunning) return { ok: false, reason: "focus" };
  const night = i.hour >= 22 || i.hour < 6;
  if (night && !i.asked) return { ok: false, reason: "night" };
  if (i.lastAt != null && i.now - i.lastAt < NUDGE_GAP_MS) return { ok: false, reason: "gap" };
  if (i.today >= DAILY_CAP[i.level]) return { ok: false, reason: "cap" };
  return { ok: true };
}
