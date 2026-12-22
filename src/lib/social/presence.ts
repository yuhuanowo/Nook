import "server-only";

/*
 * What signed-in people's timers are doing right now, for their friends and fellow group members (YPT's live
 * status). Kept in this process's memory: it is only "now", a restart forgets it, and a page that stops saying
 * (closed, asleep) fades out after STALE_MS.
 */

export type LiveState = "focus" | "break" | "paused" | "idle";
export interface Live {
  state: LiveState;
  mode: "pomodoro" | "stopwatch";
  /** server time the current stretch began, pauses taken out */
  since: number | null;
  /** a countdown's end, server time */
  endsAt: number | null;
  subject: { name: string; color?: string } | null;
  /** server time it was last said */
  at: number;
}

const STALE_MS = 3 * 60_000;
const MAX = 50_000;
const g = globalThis as { __nookPresence?: Map<string, Live> };
const live: Map<string, Live> = (g.__nookPresence ??= new Map());

/** Say what this person's timer is doing; `sentAt` (their clock) puts their times on the server's. */
export function setPresence(userId: string, p: Omit<Live, "at"> & { sentAt: number }, now = Date.now()) {
  const skew = now - p.sentAt;
  if (live.size >= MAX && !live.has(userId)) for (const [k, v] of live) if (now - v.at > STALE_MS) live.delete(k);
  live.set(userId, {
    state: p.state,
    mode: p.mode,
    since: p.since == null ? null : Math.min(now, p.since + skew),
    endsAt: p.endsAt == null ? null : Math.min(now + 86_400_000, p.endsAt + skew),
    subject: p.subject,
    at: now,
  });
}

/** Their status if they said it lately (an idle one is just "here"); null when gone quiet. */
export function presenceOf(userId: string, now = Date.now()): Live | null {
  const p = live.get(userId);
  if (!p || now - p.at > STALE_MS) return null;
  return p;
}
