import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getServerDb } from "@/lib/db/server";
import { companionThreads } from "@/lib/db/schema";
import type { Lang } from "@/i18n/lang";
import { userLang } from "@/i18n/server";
import { langLine } from "./prompt";
import { parseJsonLoose, structured } from "./fast";
import { addEpisode, addFollowup, forget, readMemory, remember } from "./memory";
import type { StoredMessage } from "./protocol";
import { getMessages, setTitle } from "./threads";

/*
 * Distillation: when a thread has gone quiet, the fast model reads what was said since the last
 * pass and writes (1) an episode summary, (2) profile changes, (3) open promises as follow-ups,
 * and a title for a new thread.
 */

export const QUIET_MS = 20 * 60_000;

const kind = z.enum(["fact", "preference", "goal"]);
export const DistillOut = z.object({
  summary: z.string().min(1).max(1200),
  mood: z.string().max(40).optional().default(""),
  title: z.string().max(40).optional(),
  facts: z
    .array(z.object({ key: z.string().min(1).max(40), value: z.string().min(1).max(300), kind: kind.catch("fact") }))
    .max(12)
    .optional()
    .default([]),
  forget: z.array(z.string().max(40)).max(12).optional().default([]),
  followups: z
    .array(z.object({ why: z.string().min(1).max(200), at: z.string().max(20).nullable().optional() }))
    .max(5)
    .optional()
    .default([]),
});
export type DistillOut = z.infer<typeof DistillOut>;

/** The JSON schema the fast model answers in (SDK structured output). */
export const DISTILL_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "這段對話在談什麼、決定了什麼、夥伴答應了什麼（最多 4 句）" },
    mood: { type: "string" },
    title: { type: "string" },
    facts: {
      type: "array",
      items: { type: "object", properties: { key: { type: "string" }, value: { type: "string" }, kind: { type: "string", enum: ["fact", "preference", "goal"] } }, required: ["key", "value", "kind"] },
    },
    forget: { type: "array", items: { type: "string" } },
    followups: { type: "array", items: { type: "object", properties: { why: { type: "string" }, at: { type: ["string", "null"] } }, required: ["why"] } },
  },
  required: ["summary", "facts", "forget", "followups"],
} as const;

/** Read the fast model's answer; tolerant of fences and prose around the JSON, strict about the shape. */
export function parseDistill(text: string): DistillOut | null {
  const raw = parseJsonLoose(text);
  if (!raw) return null;
  const r = DistillOut.safeParse(raw);
  return r.success ? r.data : null;
}

/** "YYYY-MM-DD" for an instant at a UTC offset (minutes east of UTC, as the browser gives `-getTimezoneOffset()`). */
export function dayAt(ms: number, tz: number) {
  return new Date(ms + tz * 60_000).toISOString().slice(0, 10);
}

/** "2026-12-14 21:00" or "2026-12-14" at the student's offset → epoch ms; null when it doesn't read as a time. */
export function parseLocalTime(s: string | null | undefined, tz: number): number | null {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(s.trim()) : null;
  if (!m) return null;
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0);
  return utc - tz * 60_000;
}

function transcript(msgs: StoredMessage[]) {
  return msgs
    .map((m) => {
      if (m.role === "user") return `學生：${m.text}`;
      if (m.role === "nudge") return `（夥伴主動說）${m.text}`;
      if (m.role === "local") return `（指令）${m.text}`;
      const did = (m.data.steps ?? []).filter((s) => s.summary).map((s) => `${s.summary}${s.undone ? "（被復原）" : ""}`);
      return `夥伴：${m.text}${did.length ? `\n（做了：${did.join("；")}）` : ""}`;
    })
    .join("\n")
    .slice(-12_000);
}

const SYSTEM = (lang: Lang) => `你整理「讀書夥伴」和一位學生的對話，給夥伴以後記得用。照指定的格式回答：
{"summary": "這段對話在談什麼、決定了什麼、夥伴答應了什麼（${langLine(lang)}最多 4 句）",
 "mood": "學生的狀態，一兩個詞（例如 疲倦、有幹勁、焦慮）",
 "title": "對話標題，12 字內",
 "facts": [{"key": "短名稱", "value": "內容", "kind": "fact|preference|goal"}],
 "forget": ["已經不對的舊 key"],
 "followups": [{"why": "要回頭問或做的事", "at": "YYYY-MM-DD HH:MM 或 null（下次適合的時候）"}]}
facts 只放之後還用得到、學生自己說過的事（科系、考試日期、習慣、偏好、目標），已經記得一樣的不要重複；沒有就給 []。
不要記密碼、身分證、地址、健康細節。`;

/** Distil one thread's messages since the last pass. Returns false when there was nothing new or the model failed. */
export async function distillThread(userId: string, threadId: string, tz = 480): Promise<boolean> {
  const db = getServerDb();
  const [thread] = await db
    .select()
    .from(companionThreads)
    .where(and(eq(companionThreads.id, threadId), eq(companionThreads.userId, userId)));
  if (!thread) return false;
  const since = thread.distilledAt ?? 0;
  const msgs = (await getMessages(userId, threadId)).filter((m) => m.createdAt > since);
  if (!msgs.some((m) => m.role === "user")) {
    await db.update(companionThreads).set({ distilledAt: Date.now() }).where(eq(companionThreads.id, threadId));
    return false;
  }
  const known = await readMemory(userId);
  const user = `已經記得的事：\n${known.map((k) => `- ${k.key}（${k.kind}）：${k.value}`).join("\n") || "（沒有）"}\n\n對話：\n${transcript(msgs)}`;
  const { value } = await structured<unknown>(user, DISTILL_SCHEMA, { system: SYSTEM(await userLang(userId)), timeoutMs: 60_000 });
  const parsed = DistillOut.safeParse(value);
  const out = parsed.success ? parsed.data : null;
  if (!out) return false;
  const last = msgs[msgs.length - 1].createdAt;
  await addEpisode(userId, { threadId, day: dayAt(last, tz), summary: out.summary, mood: out.mood });
  for (const k of out.forget) await forget(userId, k);
  for (const f of out.facts) await remember(userId, f.key, f.value, f.kind);
  for (const f of out.followups) await addFollowup(userId, { threadId, at: parseLocalTime(f.at, tz), why: f.why });
  if (!thread.title && out.title) await setTitle(userId, threadId, out.title);
  await db.update(companionThreads).set({ distilledAt: Date.now() }).where(eq(companionThreads.id, threadId));
  return true;
}

/** Threads that went quiet with something not yet distilled. */
export async function staleThreads(userId: string, now = Date.now()) {
  return getServerDb()
    .select({ id: companionThreads.id })
    .from(companionThreads)
    .where(
      and(
        eq(companionThreads.userId, userId),
        lt(companionThreads.updatedAt, now - QUIET_MS),
        or(isNull(companionThreads.distilledAt), lt(companionThreads.distilledAt, sql`${companionThreads.updatedAt}`)),
      ),
    )
    .limit(3);
}

const g = globalThis as { __nookDistilling?: Set<string> };
const busy: Set<string> = (g.__nookDistilling ??= new Set());

/** Distil whatever went quiet, in the background (on the next visit). Never throws. */
export function distillStale(userId: string, tz: number) {
  if (busy.has(userId)) return;
  busy.add(userId);
  void (async () => {
    try {
      for (const t of await staleThreads(userId)) await distillThread(userId, t.id, tz);
    } catch (e) {
      console.error("[agent] distill", e instanceof Error ? e.message : e);
    } finally {
      busy.delete(userId);
    }
  })();
}

const t = globalThis as { __nookDistillTimers?: Map<string, ReturnType<typeof setTimeout>> };
const timers: Map<string, ReturnType<typeof setTimeout>> = (t.__nookDistillTimers ??= new Map());

/** After a turn: distil this thread once it has been quiet for QUIET_MS (a newer turn resets the wait). */
export function scheduleDistill(userId: string, threadId: string, tz: number) {
  clearTimeout(timers.get(threadId));
  const timer = setTimeout(() => {
    timers.delete(threadId);
    distillThread(userId, threadId, tz).catch((e) => console.error("[agent] distill", e instanceof Error ? e.message : e));
  }, QUIET_MS + 5_000);
  timer.unref?.();
  timers.set(threadId, timer);
}
