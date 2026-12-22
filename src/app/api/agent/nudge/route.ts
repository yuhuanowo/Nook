import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { Lang } from "@/i18n/lang";
import { langLine } from "@/lib/agent/prompt";
import { withUserCreds } from "@/lib/agent/with-user";
import { z } from "zod";
import { structured } from "@/lib/agent/fast";
import { discover } from "@/lib/agent/models";
import { gate, type NudgeLevel } from "@/lib/agent/gate";
import { finishFollowup, readMemory, recentEpisodes } from "@/lib/agent/memory";
import { MOMENT_KINDS, NowBlock, type NudgeAction } from "@/lib/agent/protocol";
import { findSession } from "@/lib/agent/session";
import { addMessage, ensureThread } from "@/lib/agent/threads";
import { alone, nearCopy, repeatsByMeaning } from "@/lib/agent/nudge-guard";
import { NUDGE_LIMIT, REQUIRE_LOGIN, addCost, agentEnabled, usage } from "@/lib/agent/usage";
import { getUser } from "@/lib/auth/session";
import { guestBudget } from "@/lib/agent/guest-budget";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { getServerDb } from "@/lib/db/server";
import { companionMessages } from "@/lib/db/schema";
import { jsonOr } from "@/lib/http/body";

const Body = z.object({
  moment: z.object({
    kind: z.enum(MOMENT_KINDS),
    label: z.string().max(80),
    detail: z.string().max(400).optional(),
    followupId: z.string().max(64).optional(),
    /** a moment that happens at most once a study day ("first_open", "exam:<id>"): signed in, the server keeps to it
     *  across devices and tabs, which each only know what they themselves raised */
    once: z.string().max(80).optional(),
  }),
  /** when the student's study day began (their turn of the day, server time is fine): what "today" means for `once` */
  dayFrom: z.number().int().positive().optional(),
  level: z.enum(["quiet", "sometimes", "often"]),
  typing: z.boolean(),
  focusRunning: z.boolean(),
  now: NowBlock,
  threadId: z.string().max(64).optional(),
  /** signed out: what this browser remembers (signed in, the server counts) */
  lastAt: z.number().nullable().optional(),
  today: z.number().int().optional(),
});

/** Suggested actions are local commands the page runs itself (see local-router.ts). */
const COMMAND = /^(focus:\d{1,3}|break:\d{1,2}|open|plan|review|sounds:rain|sounds:off)$/;

// i18n: keep-block (the schema and the prompts are for the model; the reply language follows the student, see langLine)
const SCHEMA = {
  type: "object",
  properties: {
    say: { type: ["string", "null"], description: "一到兩句話；不值得打擾就 null" },
    action: {
      type: ["object", "null"],
      properties: { label: { type: "string" }, command: { type: "string", enum: ["focus:25", "focus:50", "break:5", "break:10", "open", "plan", "review", "sounds:rain"] } },
      required: ["label", "command"],
    },
  },
  required: ["say"],
};

// i18n: keep-block (the system prompt of the nudge: a model prompt, it stays as written)
function SYSTEM(lang?: Lang) {
  return `你是「窩 Nook」的讀書夥伴，坐在學生旁邊。系統注意到一個時刻，問你要不要主動說一句話。
規則：最多兩句，${langLine(lang)}溫和具體，不說教，不用表情符號。可以附一個建議動作（例如「開始下一個 25 分」對應 focus:25）。
「你最近主動說過」裡提過的事不要再提：學生沒接話就是不想談，換一件跟現在這個時刻有關的事，或讓 say 是 null。不值得打擾也是 null。`;
}

/** Should the companion speak up now? Rules first, then the fast model writes a line (or stays silent). */
async function handlePOST(req: Request) {
  if (!agentEnabled()) return Response.json({ say: null, reason: "off" });
  const body = Body.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const b = body.data;
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  // a model call on the operator's key: the same door as the chat
  if (!user) {
    if (process.env.DATABASE_URL && REQUIRE_LOGIN) return Response.json({ error: apiMessage(await requestLang(req), "agent.loginRequired") }, { status: 401 });
    if (!guestBudget(req)) return Response.json({ say: null, reason: "budget" });
  }

  // a once-a-day moment already raised today (another device, another tab): stay quiet
  const dayFrom = Math.max(b.dayFrom ?? Date.now() - 86_400_000, Date.now() - 2 * 86_400_000);
  const alreadyToday = async () =>
    !!user &&
    !!b.moment.once &&
    (
      await getServerDb()
        .select({ id: companionMessages.id })
        .from(companionMessages)
        .where(
          and(
            eq(companionMessages.userId, user.id),
            eq(companionMessages.role, "nudge"),
            gte(companionMessages.createdAt, dayFrom),
            sql`${companionMessages.data}->'moment'->>'once' = ${b.moment.once}`,
          ),
        )
        .limit(1)
    ).length > 0;
  if (await alreadyToday()) return Response.json({ say: null, reason: "already" });

  let lastAt = b.lastAt ?? null;
  let today = b.today ?? 0;
  if (user) {
    const u = await usage(user.id);
    today = u.nudges;
    if (today >= NUDGE_LIMIT) return Response.json({ say: null, reason: "budget" });
    const [last] = await getServerDb()
      .select({ at: companionMessages.createdAt })
      .from(companionMessages)
      .where(and(eq(companionMessages.userId, user.id), eq(companionMessages.role, "nudge")))
      .orderBy(desc(companionMessages.createdAt))
      .limit(1);
    lastAt = last?.at ?? null;
  }
  const hour = new Date(Date.now() + b.now.tz * 60_000).getUTCHours();
  const verdict = gate({
    level: b.level as NudgeLevel,
    moment: b.moment.kind,
    now: Date.now(),
    hour,
    typing: b.typing,
    focusRunning: b.focusRunning,
    lastAt,
    today,
    asked: b.moment.kind === "followup",
  });
  if (!verdict.ok) return Response.json({ say: null, reason: verdict.reason });

  // development only: an e2e test can hand the line in (x-nook-test-say) instead of asking a real model that may stay quiet
  const testSay = process.env.NODE_ENV !== "production" || process.env.NOOK_E2E === "1" ? req.headers.get("x-nook-test-say") : null;
  // a gateway that lists no model (down, or none set up): nothing to ask, so no agent process is started for it
  // (every open room asks once; each try started one and waited on a gateway that wasn't there)
  if (!testSay && !(await discover())?.length) return Response.json({ say: null, reason: "no-model" });

  // a once-a-day moment runs alone per person, model call included: a second tab waits, then finds it said (and
  // pays for no second model call)
  const speak = async (): Promise<Response> => {
    const [profile, episodes, said] = user
      ? await Promise.all([
          readMemory(user.id),
          recentEpisodes(user.id, 1),
          // what it already brought up lately, so it doesn't bring the same thing up again and again
          getServerDb()
            .select({ text: companionMessages.text, at: companionMessages.createdAt })
            .from(companionMessages)
            .where(and(eq(companionMessages.userId, user.id), eq(companionMessages.role, "nudge"), gte(companionMessages.createdAt, Date.now() - 2 * 86_400_000)))
            .orderBy(desc(companionMessages.createdAt))
            .limit(6),
        ])
      : [[], [], []];
    // the last conversation, only until it has been brought up once: fed to every nudge, it was the topic of every
    // nudge ("導數講到一半" morning after morning)
    const lastTalk = episodes[0] && (lastAt == null || lastAt < episodes[0].createdAt) ? episodes[0].summary : null;
    // i18n: keep (how long ago, inside the model's prompt)
    const ago = (at: number) => `${Math.max(1, Math.round((Date.now() - at) / 3_600_000))} 小時前`;
    // i18n: keep (the prompt the nudge is written from: a model prompt)
    const prompt = `時刻：${b.moment.label}${b.moment.detail ? `\n細節：${b.moment.detail}` : ""}\n現在：${JSON.stringify(b.now)}${profile.length ? `\n你記得：${profile.map((p) => `${p.key}：${p.value}`).join("；")}` : ""}${lastTalk ? `\n上次聊：${lastTalk}` : ""}${said.length ? `\n你最近主動說過（不要再提同一件事）：\n${said.map((x) => `- ${ago(x.at)}：${x.text}`).join("\n")}` : ""}`;
    const { value, costUsd } = testSay
      ? { value: { say: decodeURIComponent(testSay) }, costUsd: 0 }
      : await structured<{ say: string | null; action?: NudgeAction | null }>(prompt, SCHEMA, { system: SYSTEM(b.now.lang), timeoutMs: 30_000, kind: "nudge" }).catch(() => ({
          value: null,
          costUsd: 0,
        }));
    // usage counts toward the person's daily limit: a write that fails would let them past it unseen
    if (user) await addCost(user.id, costUsd, true).catch((e) => console.error("[nook] nudge cost not recorded:", e instanceof Error ? e.message : e));
    const say = value?.say?.trim().slice(0, 200) || null;
    // no answer at all (the gateway failed) leaves it for next time: the student asked to be reminded
    if (value && b.moment.followupId && user)
      await finishFollowup(user.id, b.moment.followupId).catch((e) => console.warn("[nook] follow-up not marked done (it may come up again):", e instanceof Error ? e.message : e));
    if (!say) return Response.json({ say: null, reason: "silent" });
    // the same thing again in new words (the prompt asks it not to; it still did): better quiet. Not for a follow-up
    // the student asked for. A once-a-day greeting close to yesterday's by meaning (≥ 0.8: the same topic) is quiet
    // too — plain greetings measure ≤ 0.72 against each other and pass.
    if (
      !b.moment.followupId &&
      said.length &&
      (await saysAgain(
        say,
        said.map((x) => x.text),
      ))
    )
      return Response.json({ say: null, reason: "repeat" });
    const action = value?.action && COMMAND.test(value.action.command) ? { label: value.action.label.slice(0, 24), command: value.action.command } : undefined;

    // another tab may have spoken meanwhile (a once-a-day moment runs alone, so this sees it)
    if (await alreadyToday()) return Response.json({ say: null, reason: "already" });
    const id = crypto.randomUUID();
    if (user && b.threadId) {
      await ensureThread(user.id, b.threadId);
      await addMessage(user.id, b.threadId, {
        id,
        role: "nudge",
        text: say,
        createdAt: Date.now(),
        data: { moment: { kind: b.moment.kind, label: b.moment.label, ...(b.moment.once ? { once: b.moment.once } : {}) }, ...(action ? { action } : {}) },
      });
    }
    // the session remembers it spoke (a live one now; otherwise on its next turn)
    // i18n: keep (a line in the model's session history)
    if (b.threadId) findSession({ userId: user?.id ?? null, threadId: b.threadId })?.append(`（你剛才主動對學生說：${say}）`);
    return Response.json({ say, action: action ?? null, id });
  };
  return b.moment.once && user ? alone(`nudge:${user.id}:${b.moment.once}`, async () => ((await alreadyToday()) ? Response.json({ say: null, reason: "already" }) : speak())) : speak();
}

/** Whether `say` repeats a recent line: by meaning when there is an embedding model, else only a near copy. */
async function saysAgain(say: string, recent: string[]): Promise<boolean> {
  const { embed, cosine } = await import("@/lib/study/embed");
  const r = await embed([say, ...recent], { timeoutMs: 8000 }).catch(() => null);
  if (!r) return nearCopy(say, recent);
  return repeatsByMeaning(r.vectors.slice(1).map((v) => cosine(r.vectors[0], v)));
}

export const POST = withUserCreds(handlePOST);
