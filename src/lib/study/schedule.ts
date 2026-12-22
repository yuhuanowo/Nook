import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { apiMessage } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";
import { userLang } from "@/i18n/server";
import { langLine } from "@/lib/agent/prompt";
import { getServerDb } from "@/lib/db/server";
import { focusSessions, studyDeliveries, studyMistakes, studySchedules, subjects, tasks } from "@/lib/db/schema";

/*
 * Scheduled reminders (B4). All off until the student turns one on (設定 → 帳號 → 定時提醒):
 *   daily_review  每日回顧 at a time they choose — the fast model writes 2–3 sentences from
 *                 today's real numbers (focus minutes, tasks done, mistakes due). Uses a model.
 *   weekly_plan   每週計畫檢查 on a weekday + time — the fast model looks at the plan and the
 *                 week's minutes by subject. Uses a model.
 *   review_due    複習提醒 — mistakes whose spaced-repetition day has come (no model; the page
 *                 adds the 單字卡 it still has as 不熟).
 * They run on the server's minute tick and, as a catch-up, when the student next opens Nook;
 * a claimed run (last_day) never repeats. A model run goes through the student's credentials
 * and counts against Nook's quota on Nook's key; out of quota, the daily review falls back to
 * the plain numbers. What a reminder says is a delivery (shown once as the companion's bubble)
 * and a nudge in their latest thread.
 */

export type ScheduleKind = "daily_review" | "weekly_plan" | "review_due";
const KINDS: ScheduleKind[] = ["daily_review", "weekly_plan", "review_due"];
export const USES_MODEL: Record<ScheduleKind, boolean> = { daily_review: true, weekly_plan: true, review_due: false };
const DEFAULTS: Record<ScheduleKind, { time: string; weekday: number }> = {
  daily_review: { time: "21:30", weekday: 0 },
  weekly_plan: { time: "20:00", weekday: 0 },
  review_due: { time: "19:00", weekday: 0 },
};

interface Schedule {
  kind: ScheduleKind;
  enabled: boolean;
  time: string;
  weekday: number;
  timeZone: string;
  lastDay: string | null;
}

const DEFAULT_ZONE = "Asia/Taipei";

/** A real IANA zone, or the default. */
function validZone(z: string | null | undefined): string {
  if (!z) return DEFAULT_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return z;
  } catch {
    return DEFAULT_ZONE;
  }
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The student's local day, time, weekday and UTC offset in their zone (daylight saving included). Pure, for tests. */
export function localNow(timeZone: string, now = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: validZone(timeZone), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  const hhmm = `${parts.hour}:${parts.minute}`;
  // the local wall clock as if it were UTC, minus the real instant: the zone's offset right now
  const offsetMs = Date.parse(`${day}T${hhmm}:00Z`) - Math.floor(now / 60_000) * 60_000;
  return { day, hhmm, weekday: WEEKDAYS.indexOf(parts.weekday), offsetMs };
}

/** Is it time (and not run yet today)? Pure, for tests. */
export function isDue(s: Pick<Schedule, "enabled" | "kind" | "time" | "weekday" | "timeZone" | "lastDay">, now = Date.now()): boolean {
  if (!s.enabled) return false;
  const n = localNow(s.timeZone, now);
  if (s.lastDay === n.day) return false;
  if (s.kind === "weekly_plan" && n.weekday !== s.weekday) return false;
  return n.hhmm >= s.time;
}

export async function getSchedules(userId: string): Promise<Schedule[]> {
  const rows = await getServerDb().select().from(studySchedules).where(eq(studySchedules.userId, userId));
  return KINDS.map((kind) => {
    const r = rows.find((x) => x.kind === kind);
    return r
      ? { kind, enabled: r.enabled, time: r.time, weekday: r.weekday, timeZone: r.timeZone, lastDay: r.lastDay }
      : { kind, enabled: false, ...DEFAULTS[kind], timeZone: DEFAULT_ZONE, lastDay: null };
  });
}

export async function saveSchedule(userId: string, kind: ScheduleKind, patch: Partial<Pick<Schedule, "enabled" | "time" | "weekday" | "timeZone">>): Promise<Schedule[]> {
  const cur = (await getSchedules(userId)).find((s) => s.kind === kind)!;
  const next = {
    enabled: patch.enabled ?? cur.enabled,
    time: /^\d{2}:\d{2}$/.test(patch.time ?? "") ? patch.time! : cur.time,
    weekday: patch.weekday !== undefined && patch.weekday >= 0 && patch.weekday <= 6 ? Math.round(patch.weekday) : cur.weekday,
    timeZone: patch.timeZone ? validZone(patch.timeZone) : cur.timeZone,
  };
  // turning one on (or moving its time) today shouldn't fire it for a time already past: it starts tomorrow
  const today = localNow(next.timeZone).day;
  const passed = localNow(next.timeZone).hhmm >= next.time;
  const lastDay = next.enabled && (!cur.enabled || patch.time) && passed ? today : cur.lastDay;
  await getServerDb()
    .insert(studySchedules)
    .values({ userId, kind, ...next, lastDay, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: [studySchedules.userId, studySchedules.kind], set: { ...next, lastDay, updatedAt: Date.now() } });
  return getSchedules(userId);
}

/** Claim today's run (so two servers, or a tick and a visit, don't both run it). */
async function claim(userId: string, kind: ScheduleKind, day: string): Promise<boolean> {
  const r = await getServerDb()
    .update(studySchedules)
    .set({ lastDay: day, updatedAt: Date.now() })
    .where(and(eq(studySchedules.userId, userId), eq(studySchedules.kind, kind), or(isNull(studySchedules.lastDay), sql`${studySchedules.lastDay} <> ${day}`)))
    .returning({ kind: studySchedules.kind });
  return r.length > 0;
}

/** Run whatever is due: for everyone (the minute tick) or one person (catch-up on a visit). */
export async function runDue(onlyUser?: string, now = Date.now()): Promise<number> {
  const db = getServerDb();
  const rows = await db
    .select()
    .from(studySchedules)
    .where(and(eq(studySchedules.enabled, true), ...(onlyUser ? [eq(studySchedules.userId, onlyUser)] : [])));
  let ran = 0;
  for (const r of rows) {
    const s: Schedule = { kind: r.kind, enabled: r.enabled, time: r.time, weekday: r.weekday, timeZone: r.timeZone, lastDay: r.lastDay };
    if (!isDue(s, now)) continue;
    if (!(await claim(r.userId, r.kind, localNow(r.timeZone, now).day))) continue;
    try {
      const { asUser } = await import("@/lib/agent/creds");
      await asUser(r.userId, () => runOne(r.userId, s, now));
      ran++;
    } catch (e) {
      console.warn("[schedule]", r.kind, e instanceof Error ? e.message : e);
    }
  }
  return ran;
}

/** What today looked like, from the synced rows (no model). */
async function todayFacts(userId: string, timeZone: string, now: number) {
  const db = getServerDb();
  const { day, offsetMs } = localNow(timeZone, now);
  const start = Date.parse(`${day}T00:00:00Z`) - offsetMs;
  const [mins] = await db
    .select({ ms: sql<number>`coalesce(sum(${focusSessions.durationMs}), 0)::bigint` })
    .from(focusSessions)
    .where(and(eq(focusSessions.userId, userId), eq(focusSessions.phase, "focus"), gte(focusSessions.endedAt, start), isNull(focusSessions.deletedAt)));
  const done = await db
    .select({ title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.completedAt), gte(tasks.completedAt, start), isNull(tasks.deletedAt)))
    .limit(10);
  const open = await db
    .select({ title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.day, day), isNull(tasks.completedAt), isNull(tasks.deletedAt)))
    .limit(10);
  return { day, minutes: Math.round(Number(mins?.ms ?? 0) / 60_000), done: done.map((t) => t.title), open: open.map((t) => t.title), due: await dueCount(userId, now) };
}

const dueCount = async (userId: string, now: number) => {
  const [r] = await getServerDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(studyMistakes)
    .where(and(eq(studyMistakes.userId, userId), isNull(studyMistakes.resolvedAt), lte(sql`coalesce(${studyMistakes.dueAt}, 0)`, now)));
  return Number(r?.n ?? 0);
};

// i18n: keep-block (the system prompts of the reminders: model prompts; the reply language comes from langLine)
function dailySystem(lang: Lang) {
  return (
    "你是溫暖、不囉嗦的讀書夥伴。用 2～3 句話幫學生回顧今天（" +
    langLine(lang) +
    "）：先具體說做到的（用數字），再提一件明天可以接著做的事。規則：只寫資料裡真的有的事；數字是 0 的項目不要提，也不要把沒做的事包裝成優點（不要「沈澱」「休息也很好」之類的話）；不說教，不堆驚嘆號，不用表情符號。"
  );
}
// i18n: keep-block (a model prompt)
function weeklySystem(lang: Lang) {
  return "你是讀書夥伴，每週幫學生看一次計畫。用 2～3 句話（" + langLine(lang) + "）：這週的進度（數字）、哪一科最需要補、問他要不要一起調整下週。語氣平實。";
}

async function runOne(userId: string, s: Schedule, now: number) {
  // the reminder is written in the student's saved language (background: no request to read it from)
  const lang = await userLang(userId);
  const T = (key: string, values?: Record<string, string | number>) => apiMessage(lang, `schedule.${key}`, values);
  if (s.kind === "review_due") {
    const n = await dueCount(userId, now);
    // no mistakes due: the page decides (it knows the flashcards still not solid; with none either, it stays quiet)
    if (!n) return deliver(userId, s.kind, T("reviewNone"), { label: T("actionFlashcards"), kind: "open_cards" }, T("labelReview"), false);
    return deliver(userId, s.kind, T("reviewDue", { count: n }), { label: T("actionMistakes"), kind: "mistakes_quiz" }, T("labelReview"));
  }
  const facts = await todayFacts(userId, s.timeZone, now);
  const { canTakeTurn, takeTurn, addCost } = await import("@/lib/agent/usage");
  const budget = await canTakeTurn(userId);
  if (s.kind === "daily_review") {
    // an empty day: no model, no filler — one plain, honest line (nothing to praise or count)
    if (!facts.minutes && !facts.done.length && !facts.due) {
      return deliver(userId, s.kind, facts.open.length ? T("emptyOpen", { count: facts.open.length }) : T("emptyNone"), { label: T("actionCompanion"), kind: "open_companion" }, T("labelDaily"));
    }
    const done = facts.done.length ? T("dailyDone", { list: facts.done.slice(0, 3).join(T("quoteSep")) }) : "";
    const open = facts.open.length ? T("dailyOpen", { count: facts.open.length }) : "";
    const due = facts.due ? T("dailyDue", { count: facts.due }) : "";
    const plain = `${T("dailyLine", { minutes: facts.minutes, done })}${[open, due].filter(Boolean).join(T("joiner"))}`;
    if (!budget.ok) return deliver(userId, s.kind, plain, facts.due ? { label: T("actionMistakes"), kind: "mistakes_quiz" } : { label: T("actionCompanion"), kind: "open_companion" }, T("labelDaily"));
    const { structured } = await import("@/lib/agent/fast");
    const r = await structured<{ say: string }>(
      // i18n: keep (the facts the model reads: a model prompt)
      `今天（${facts.day}）：專注 ${facts.minutes} 分鐘；完成的任務：${facts.done.join("、") || "沒有"}；今天還沒做完的：${facts.open.join("、") || "沒有"}；到期的錯題：${facts.due} 題。`,
      { type: "object", properties: { say: { type: "string", maxLength: 160 } }, required: ["say"] },
      {
        system: dailySystem(lang),
        timeoutMs: 40_000,
        kind: "nudge",
      },
    ).catch(() => ({ value: null, costUsd: 0 }));
    await takeTurn(userId);
    if (r.value || r.costUsd) await addCost(userId, r.costUsd, true); // counted as a nudge whatever the model costs
    return deliver(
      userId,
      s.kind,
      r.value?.say?.trim() || plain,
      facts.due ? { label: T("actionMistakes"), kind: "mistakes_quiz" } : { label: T("actionCompanion"), kind: "open_companion" },
      T("labelDaily"),
    );
  }
  // weekly_plan
  const { getPlan, planStatus } = await import("@/lib/agent/plans");
  const plan = await getPlan(userId);
  const week = await weekBySubject(userId, now);
  const plain = plan
    ? T("weeklyPlan", {
        goal: plan.goal,
        status: (() => {
          const st = planStatus(plan, facts.day);
          return T("weeklyStatus", { planned: st.planned, done: st.done, behind: st.behind.length ? T("weeklyBehind", { count: st.behind.length }) : "" });
        })(),
      })
    : T("weeklyNoPlan", { minutes: week.reduce((n, x) => n + x.minutes, 0) });
  if (!budget.ok) return deliver(userId, s.kind, plain, { label: T("actionNextWeek"), kind: "open_companion" }, T("labelWeekly"));
  const { structured } = await import("@/lib/agent/fast");
  const r = await structured<{ say: string }>(
    // i18n: keep (the facts the model reads: a model prompt)
    `${plan ? `計畫：${plan.goal}（到 ${plan.until}）；${JSON.stringify(planStatus(plan, facts.day))}` : "還沒有讀書計畫"}\n這 7 天每科專注分鐘：${week.map((w) => `${w.subject} ${w.minutes}`).join("、") || "沒有紀錄"}`,
    { type: "object", properties: { say: { type: "string", maxLength: 200 } }, required: ["say"] },
    { system: weeklySystem(lang), timeoutMs: 40_000, kind: "nudge" },
  ).catch(() => ({ value: null, costUsd: 0 }));
  await takeTurn(userId);
  if (r.value || r.costUsd) await addCost(userId, r.costUsd, true); // counted as a nudge whatever the model costs
  return deliver(userId, s.kind, r.value?.say?.trim() || plain, { label: T("actionNextWeek"), kind: "open_companion" }, T("labelWeekly"));
}

async function weekBySubject(userId: string, now: number) {
  const db = getServerDb();
  const since = now - 7 * 86_400_000;
  const rows = await db
    .select({ subject: subjects.name, ms: sql<number>`coalesce(sum(${focusSessions.durationMs}), 0)::bigint` })
    .from(focusSessions)
    .leftJoin(subjects, eq(subjects.id, focusSessions.subjectId))
    .where(and(eq(focusSessions.userId, userId), eq(focusSessions.phase, "focus"), gte(focusSessions.endedAt, since), isNull(focusSessions.deletedAt)))
    .groupBy(subjects.name);
  // i18n: keep (a subject label inside the model's input, not shown to the student)
  return rows.map((r) => ({ subject: r.subject ?? "未分類", minutes: Math.round(Number(r.ms) / 60_000) }));
}

/** Keep what a reminder says, and put it in their latest thread as a nudge. An empty text records nothing. */
async function deliver(userId: string, kind: ScheduleKind, text: string, action: { label: string; kind: "mistakes_quiz" | "open_companion" | "open_cards" } | null, label: string, inThread = true) {
  if (!text) return;
  const { addMessage, ensureThread, listThreads } = await import("@/lib/agent/threads");
  let threadId: string | null = null;
  if (inThread) {
    const [latest] = await listThreads(userId, 1);
    threadId = latest?.id ?? randomUUID();
    await ensureThread(userId, threadId);
    const moment = { kind: kind === "daily_review" ? "scheduled_review" : kind === "weekly_plan" ? "plan_check" : "review_due", label } as const;
    await addMessage(userId, threadId, { id: randomUUID(), role: "nudge", text, createdAt: Date.now(), data: { moment } });
  }
  await getServerDb().insert(studyDeliveries).values({ id: randomUUID(), userId, kind, text, action, threadId, createdAt: Date.now() });
}

/** Deliveries not shown yet (newest first). */
export async function unseenDeliveries(userId: string) {
  return getServerDb()
    .select({
      id: studyDeliveries.id,
      kind: studyDeliveries.kind,
      text: studyDeliveries.text,
      action: studyDeliveries.action,
      threadId: studyDeliveries.threadId,
      createdAt: studyDeliveries.createdAt,
    })
    .from(studyDeliveries)
    .where(and(eq(studyDeliveries.userId, userId), isNull(studyDeliveries.seenAt)))
    .orderBy(desc(studyDeliveries.createdAt))
    .limit(5);
}

export async function markDeliverySeen(userId: string, id: string) {
  await getServerDb()
    .update(studyDeliveries)
    .set({ seenAt: Date.now() })
    .where(and(eq(studyDeliveries.userId, userId), eq(studyDeliveries.id, id)));
}

/* ------------------------------ the server's minute tick ------------------------------ */

const g = globalThis as { __nookScheduler?: ReturnType<typeof setInterval> };

/** Start the once-a-minute check (instrumentation, production; NOOK_SCHEDULER=0 turns it off). */
export function startScheduler() {
  if (g.__nookScheduler || process.env.NOOK_SCHEDULER === "0" || !process.env.DATABASE_URL) return;
  g.__nookScheduler = setInterval(() => void runDue().catch((e) => console.warn("[schedule]", e instanceof Error ? e.message : e)), 60_000);
  g.__nookScheduler.unref?.();
}

/** Development and tests only: run one reminder now, whatever the time. */
export async function runNow(userId: string, kind: ScheduleKind, at = Date.now()) {
  const s = (await getSchedules(userId)).find((x) => x.kind === kind)!;
  await runOne(userId, { ...s, enabled: true }, at);
}
