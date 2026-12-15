import { and, desc, eq } from "drizzle-orm";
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
import { NUDGE_LIMIT, REQUIRE_LOGIN, addCost, agentEnabled, usage } from "@/lib/agent/usage";
import { getUser } from "@/lib/auth/session";
import { guestBudget } from "@/lib/agent/guest-budget";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { getServerDb } from "@/lib/db/server";
import { companionMessages } from "@/lib/db/schema";
import { jsonOr } from "@/lib/http/body";

const Body = z.object({
  moment: z.object({ kind: z.enum(MOMENT_KINDS), label: z.string().max(80), detail: z.string().max(400).optional(), followupId: z.string().max(64).optional() }),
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
不值得打擾、或你剛說過類似的話，就讓 say 是 null。`;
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

  const [profile, episodes] = user ? await Promise.all([readMemory(user.id), recentEpisodes(user.id, 1)]) : [[], []];
  // i18n: keep (the prompt the nudge is written from: a model prompt)
  const prompt = `時刻：${b.moment.label}${b.moment.detail ? `\n細節：${b.moment.detail}` : ""}\n現在：${JSON.stringify(b.now)}${profile.length ? `\n你記得：${profile.map((p) => `${p.key}：${p.value}`).join("；")}` : ""}${episodes[0] ? `\n上次聊：${episodes[0].summary}` : ""}`;
  const { value, costUsd } = testSay
    ? { value: { say: decodeURIComponent(testSay) }, costUsd: 0 }
    : await structured<{ say: string | null; action?: NudgeAction | null }>(prompt, SCHEMA, { system: SYSTEM(b.now.lang), timeoutMs: 30_000, kind: "nudge" }).catch(() => ({
        value: null,
        costUsd: 0,
      }));
  if (user) await addCost(user.id, costUsd, true).catch(() => {});
  const say = value?.say?.trim().slice(0, 200) || null;
  if (b.moment.followupId && user) await finishFollowup(user.id, b.moment.followupId).catch(() => {});
  if (!say) return Response.json({ say: null, reason: "silent" });
  const action = value?.action && COMMAND.test(value.action.command) ? { label: value.action.label.slice(0, 24), command: value.action.command } : undefined;

  const id = crypto.randomUUID();
  if (user && b.threadId) {
    await ensureThread(user.id, b.threadId);
    await addMessage(user.id, b.threadId, { id, role: "nudge", text: say, createdAt: Date.now(), data: { moment: { kind: b.moment.kind, label: b.moment.label }, ...(action ? { action } : {}) } });
  }
  // the session remembers it spoke (a live one now; otherwise on its next turn)
  // i18n: keep (a line in the model's session history)
  if (b.threadId) findSession({ userId: user?.id ?? null, threadId: b.threadId })?.append(`（你剛才主動對學生說：${say}）`);
  return Response.json({ say, action: action ?? null, id });
}

export const POST = withUserCreds(handlePOST);
