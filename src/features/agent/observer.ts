"use client";

import { useEffect } from "react";
import { useRoomUi } from "@/features/room/store";
import { minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { timerEvents, useTimer } from "@/features/timer/store";
import { useSessionUser } from "@/lib/auth/session-client";
import type { MomentKind, NudgeAction } from "@/lib/agent/protocol";
import { getDb } from "@/lib/db/local";
import { daysUntil, studyDay, studyDayStart } from "@/lib/db/types";
import { nowBlock, refreshThread, saveThread, useChat, type ChatMsg } from "./chat";
import { tr } from "@/i18n/translator";
import type { StepT } from "./steps";

/*
 * Noticing. The page watches the room for moments worth a word (a session just ended, a
 * break ran long, the evening review, an exam close with nothing planned, a streak about
 * to break, a follow-up that came due) and asks /api/agent/nudge. The server's gate and
 * the fast model decide whether the companion actually speaks.
 */

/** Is the student typing to the companion right now (the composer sets it). */
export const typing = { now: false };

/** The moment's words, in the room's language at the time it's raised (the bubble and the thread show them). */
const mt = (key: string, values?: Record<string, string | number>) => (tr("companion") as unknown as StepT)(key, values);

const LOCAL = "nook.companion.nudges";
interface Seen {
  day: string;
  count: number;
  lastAt: number | null;
  /** moments already raised today (one each) */
  once: string[];
}
function seen(): Seen {
  try {
    const s = JSON.parse(localStorage.getItem(LOCAL) ?? "null") as Seen | null;
    if (s && s.day === studyDay(Date.now())) return s;
  } catch {}
  return { day: studyDay(Date.now()), count: 0, lastAt: null, once: [] };
}
const remember = (s: Seen) => localStorage.setItem(LOCAL, JSON.stringify(s));

let inflight = false;
/** the server wants a sign-in for this: no use asking again until someone has signed in */
let needsLogin = false;
if (typeof window !== "undefined") window.addEventListener("nook:account-changed", () => (needsLogin = false));

/** Raise one moment. `once` keys a moment that should happen at most once a day. */
export async function raise(kind: MomentKind, label: string, opts: { detail?: string; once?: string; followupId?: string } = {}) {
  const s = seen();
  if (opts.once && s.once.includes(opts.once)) return;
  const chat = useChat.getState();
  if (chat.nudgeLevel === "quiet" || inflight || chat.busy || (needsLogin && !useSessionUser.getState().user)) return;
  inflight = true;
  try {
    const t = useTimer.getState();
    const r = await fetch("/api/agent/nudge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        moment: { kind, label, ...(opts.detail ? { detail: opts.detail } : {}), ...(opts.followupId ? { followupId: opts.followupId } : {}), ...(opts.once ? { once: opts.once } : {}) },
        // "today" is the study day: the server keeps a once-a-day moment to it across devices
        dayFrom: studyDayStart(studyDay(Date.now())),
        level: chat.nudgeLevel,
        typing: typing.now,
        focusRunning: t.status === "running" && t.phase === "focus",
        now: nowBlock(),
        threadId: chat.threadId,
        lastAt: s.lastAt,
        today: s.count,
      }),
    });
    needsLogin = r.status === 401;
    if (!r.ok) return; // not said, and not used up: the next moment tries again
    const j = (await r.json().catch(() => ({}))) as { say?: string | null; action?: NudgeAction | null; id?: string; reason?: string };
    if (opts.once) s.once.push(opts.once);
    if (j.say) {
      s.count++;
      s.lastAt = Date.now();
      const msg: ChatMsg = { id: j.id ?? crypto.randomUUID(), role: "nudge", text: j.say, createdAt: Date.now(), data: { moment: { kind, label }, ...(j.action ? { action: j.action } : {}) } };
      const st = useChat.getState();
      st.set({ bubble: { id: msg.id, text: j.say, label, ...(j.action ? { action: j.action } : {}) }, msgs: [...st.msgs, msg] });
      saveThread();
      if (useRoomUi.getState().panel === "companion") void refreshThread();
    }
    remember(s);
  } catch {
    /* offline: try again at the next moment */
  } finally {
    inflight = false;
  }
}

async function today() {
  const db = getDb();
  const now = Date.now();
  const day = studyDay(now);
  const [sessions, exams, tasks] = await Promise.all([
    db.sessions
      .where("startedAt")
      .above(now - 60 * 86_400_000)
      .toArray(),
    db.exams.where("at").above(now).toArray(),
    db.tasks.where("day").equals(day).toArray(),
  ]);
  const live = sessions.filter((s) => !s.deletedAt);
  const byDay = minutesByDay(live);
  const yesterday = studyDay(now - 86_400_000);
  return {
    minutes: Math.round(todayStats(live, day).minutes),
    streakYesterday: streak(byDay, yesterday),
    exam: exams.filter((e) => !e.deletedAt).sort((a, b) => a.at - b.at)[0] ?? null,
    done: tasks.filter((t) => !t.deletedAt && t.completedAt).length,
  };
}

/** Mounted once in the room. */
export function useCompanionObserver() {
  // a focus session just ended (with what they wrote); a break ran over
  useEffect(() => {
    let breakEnded: number | null = null;
    const off = timerEvents.onComplete(async (s) => {
      if (s.phase === "focus") {
        breakEnded = null;
        const task = s.taskId ? await getDb().tasks.get(s.taskId) : null;
        const min = Math.round(s.durationMs / 60_000);
        // give them a moment to write what they finished
        setTimeout(async () => {
          const note = (await getDb().sessions.where("startedAt").equals(s.startedAt).first())?.note;
          void raise("session_done", `${mt("moment.sessionDone", { min })}${task ? ` · ${task.title}` : ""}`, note ? { detail: mt("moment.wrote", { note }) } : {});
        }, 20_000);
      } else breakEnded = Date.now();
    });
    const t = setInterval(() => {
      const timer = useTimer.getState();
      if (breakEnded && timer.status !== "running" && Date.now() - breakEnded > 5 * 60_000) {
        const over = Math.round((Date.now() - breakEnded) / 60_000);
        breakEnded = null;
        void raise("break_over", mt("moment.breakOver", { min: over }));
      }
    }, 30_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, []);

  // first open of the day, the evening review, an exam with no plan, a streak at risk, follow-ups
  useEffect(() => {
    const signed = () => !!useSessionUser.getState().user;
    const first = setTimeout(() => void raise("first_open", mt("moment.firstOpen"), { once: "first_open" }), 25_000);
    let doneBefore: number | null = null;
    const tick = async () => {
      const h = new Date().getHours();
      const d = await today();
      // a task from the plan got finished (常常 only)
      if (doneBefore != null && d.done > doneBefore && signed()) {
        const r = await fetch("/api/agent/memory").catch(() => null);
        const plan = r?.ok ? ((await r.json()) as { plan: { goal: string } | null }).plan : null;
        if (plan) void raise("plan_task_done", mt("moment.planTaskDone", { goal: plan.goal }));
      }
      doneBefore = d.done;
      if (h >= 21 && d.minutes > 0) void raise("evening_review", mt("moment.eveningReview", { min: d.minutes }), { once: "evening_review" });
      if (h >= 20 && d.minutes === 0 && d.streakYesterday >= 2) void raise("streak_risk", mt("moment.streakRisk", { days: d.streakYesterday }), { once: "streak_risk" });
      if (d.exam && d.exam.at - Date.now() < 7 * 86_400_000 && signed()) {
        const r = await fetch("/api/agent/memory").catch(() => null);
        const plan = r?.ok ? ((await r.json()) as { plan: unknown }).plan : null;
        const days = daysUntil(d.exam.at);
        if (!plan) void raise("exam_no_plan", mt("moment.examNoPlan", { name: d.exam.name, days }), { once: `exam:${d.exam.id}` });
      }
      if (signed()) {
        const r = await fetch("/api/agent/followups").catch(() => null);
        const due = r?.ok ? ((await r.json()) as { due: { id: string; why: string }[] }).due : [];
        if (due[0]) void raise("followup", mt("moment.followup"), { detail: due[0].why, followupId: due[0].id, once: `followup:${due[0].id}` });
      }
    };
    const t = setInterval(() => void tick(), 5 * 60_000);
    const start = setTimeout(() => void tick(), 60_000);
    return () => {
      clearTimeout(first);
      clearTimeout(start);
      clearInterval(t);
    };
  }, []);
}
