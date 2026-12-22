import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { agentUsage, aiUsage, user, userAiSettings } from "@/lib/db/schema";
import { creds } from "./creds";
import { site } from "./site";

/*
 * Budgets and the usage ledger.
 *   agent_usage  per person per day: turns, nudges and spend on Nook's key (the free quota)
 *   ai_usage     every model call (turns per model, fast jobs, OCR, embeddings, checks), with who paid:
 *                "nook" (Nook's key) or "own" (the student's key). Shown to the student (用量) and to admins.
 * Limits: an admin's per-person override, else the site default (site.ts), else the env.
 * Work on a student's own key never counts against Nook's quota.
 */

/** Nudges (fast model) a day: their own, smaller budget. */
export const NUDGE_LIMIT = Number(process.env.NOOK_AGENT_NUDGE_LIMIT || 12);
/** Signed out people can't use it unless NOOK_AGENT_REQUIRE_LOGIN=0 (then a per-IP hourly budget applies). */
export const REQUIRE_LOGIN = process.env.NOOK_AGENT_REQUIRE_LOGIN !== "0";

const today = () => new Date().toISOString().slice(0, 10);

export async function usage(userId: string) {
  const [row] = await getServerDb()
    .select({ count: agentUsage.count, nudges: agentUsage.nudges, costMicros: agentUsage.costMicros })
    .from(agentUsage)
    .where(and(eq(agentUsage.userId, userId), eq(agentUsage.day, today())));
  return { turns: row?.count ?? 0, nudges: row?.nudges ?? 0, usd: (row?.costMicros ?? 0) / 1e6 };
}

/** This person's daily limits on Nook's key. */
export async function limitsFor(userId: string): Promise<{ turns: number; usd: number; blocked: boolean; custom: boolean }> {
  const s = site();
  const [o] = await getServerDb()
    .select({ turns: userAiSettings.limitTurns, usd: userAiSettings.limitUsd, blocked: userAiSettings.blocked })
    .from(userAiSettings)
    .where(eq(userAiSettings.userId, userId))
    .catch(() => []);
  return { turns: o?.turns ?? s.dailyTurns, usd: o?.usd ?? s.dailyUsd, blocked: !!o?.blocked, custom: o?.turns != null || o?.usd != null };
}

/** Is there budget left for one more main-model turn? (Always, on the student's own key.) */
export async function canTakeTurn(userId: string) {
  if (creds().source === "own") return { ok: true as const };
  const [u, l] = await Promise.all([usage(userId), limitsFor(userId)]);
  // `key` is a path in the `api` catalogue: the route says it in the student's language
  if (l.blocked) return { ok: false as const, key: "agent.usage.blocked", values: undefined };
  if (u.turns >= l.turns) return { ok: false as const, key: "agent.usage.turns", values: { limit: l.turns } };
  if (l.usd > 0 && u.usd >= l.usd) return { ok: false as const, key: "agent.usage.spent", values: undefined };
  return { ok: true as const };
}

/**
 * What the SDK says a model cost, when it can know. It has Claude's price list only and prices every other model by it, so a
 * model of one's own, or a free one, "costs" dollars nobody pays and used up the day's budget in one long read. Those count
 * by turns alone, and the ledger says the price isn't known.
 */
export const knownCost = (model: string, usd: number | null | undefined): number | null => (usd != null && /claude/i.test(model) ? usd : null);

/** Count one turn against the free quota (not on the student's own key). */
export async function takeTurn(userId: string) {
  if (creds().source === "own") return true;
  await getServerDb()
    .insert(agentUsage)
    .values({ userId, day: today(), count: 1 })
    .onConflictDoUpdate({ target: [agentUsage.userId, agentUsage.day], set: { count: sql`${agentUsage.count} + 1` } });
  return true;
}

/** Add spend to the free quota (not on the student's own key). */
export async function addCost(userId: string, usd: number, nudge = false) {
  if (creds().source === "own") return;
  const micros = Math.max(0, Math.round(usd * 1e6));
  await getServerDb()
    .insert(agentUsage)
    .values({ userId, day: today(), count: 0, costMicros: micros, nudges: nudge ? 1 : 0 })
    .onConflictDoUpdate({
      target: [agentUsage.userId, agentUsage.day],
      set: { costMicros: sql`${agentUsage.costMicros} + ${micros}`, ...(nudge ? { nudges: sql`${agentUsage.nudges} + 1` } : {}) },
    });
}

type UsageKind = "chat" | "job" | "fast" | "nudge" | "ocr" | "embed" | "check";

/** Write one model call to the ledger, for whoever the current work is for. Never throws. */
export async function recordUsage(e: { kind: UsageKind; model: string; inputTokens?: number; outputTokens?: number; costUsd?: number | null }) {
  const c = creds();
  if (!process.env.DATABASE_URL || !e.model) return;
  if (!e.inputTokens && !e.outputTokens && !e.costUsd) return;
  try {
    await getServerDb()
      .insert(aiUsage)
      .values({
        userId: c.userId,
        day: today(),
        at: Date.now(),
        source: c.source,
        kind: e.kind,
        model: e.model,
        inputTokens: Math.max(0, Math.round(e.inputTokens ?? 0)),
        outputTokens: Math.max(0, Math.round(e.outputTokens ?? 0)),
        costMicros: knownCost(e.model, e.costUsd) == null ? null : Math.max(0, Math.round(e.costUsd! * 1e6)),
      });
  } catch {
    /* the ledger must never break a reply */
  }
}

/** The SDK's per-model totals are cumulative; record what changed since `prev`. Pure, for tests. */
export function usageDelta(
  prev: { cost: number; models: Record<string, { in: number; out: number; cost: number }> } | null,
  now: { cost: number; models: Record<string, { in: number; out: number; cost: number }> },
): { cost: number; models: Record<string, { in: number; out: number; cost: number }> } {
  const p = prev ?? { cost: 0, models: {} };
  // a total that went down means the SDK started over (/clear, a fresh process without a saved total)
  const reset = now.cost + 1e-9 < p.cost;
  const models: Record<string, { in: number; out: number; cost: number }> = {};
  for (const [m, v] of Object.entries(now.models)) {
    const b = reset ? undefined : p.models[m];
    const d = { in: Math.max(0, v.in - (b?.in ?? 0)), out: Math.max(0, v.out - (b?.out ?? 0)), cost: Math.max(0, v.cost - (b?.cost ?? 0)) };
    if (d.in || d.out || d.cost) models[m] = d;
  }
  return { cost: Math.max(0, now.cost - (reset ? 0 : p.cost)), models };
}

/* ------------------------------ reports ------------------------------ */

const group = (since: string, userId?: string) =>
  getServerDb()
    .select({
      source: aiUsage.source,
      model: aiUsage.model,
      kind: aiUsage.kind,
      calls: sql<number>`count(*)::int`,
      inputTokens: sql<number>`coalesce(sum(${aiUsage.inputTokens}),0)::bigint`,
      outputTokens: sql<number>`coalesce(sum(${aiUsage.outputTokens}),0)::bigint`,
      micros: sql<number | null>`sum(${aiUsage.costMicros})::bigint`,
    })
    .from(aiUsage)
    .where(and(gte(aiUsage.day, since), ...(userId ? [eq(aiUsage.userId, userId)] : [])))
    .groupBy(aiUsage.source, aiUsage.model, aiUsage.kind)
    .then((rows) =>
      rows.map((r) => ({
        source: r.source as "nook" | "own",
        model: r.model,
        kind: r.kind,
        calls: Number(r.calls),
        inputTokens: Number(r.inputTokens),
        outputTokens: Number(r.outputTokens),
        usd: r.micros == null ? null : Number(r.micros) / 1e6,
      })),
    );

const monthStart = () => today().slice(0, 8) + "01";
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** For the student: today and this month, by model and who paid, and what is left of the free quota. */
export async function myUsage(userId: string) {
  const [day, month, u, l] = await Promise.all([group(today(), userId), group(monthStart(), userId), usage(userId), limitsFor(userId)]);
  return { today: day, month, quota: { turns: l.turns, usd: l.usd, usedTurns: u.turns, usedUsd: u.usd, blocked: l.blocked } };
}

/** For admins: every person, the last `days` days. */
export async function siteUsage(days = 30) {
  const since = daysAgo(days - 1);
  const db = getServerDb();
  const [byModel, daily, top] = await Promise.all([
    group(since),
    db
      .select({
        day: aiUsage.day,
        source: aiUsage.source,
        calls: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}),0)::bigint`,
        micros: sql<number>`coalesce(sum(${aiUsage.costMicros}),0)::bigint`,
      })
      .from(aiUsage)
      .where(gte(aiUsage.day, since))
      .groupBy(aiUsage.day, aiUsage.source)
      .orderBy(aiUsage.day),
    db
      .select({
        userId: aiUsage.userId,
        name: user.name,
        email: user.email,
        calls: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}),0)::bigint`,
        micros: sql<number>`coalesce(sum(${aiUsage.costMicros}),0)::bigint`,
        own: sql<number>`count(*) filter (where ${aiUsage.source} = 'own')::int`,
      })
      .from(aiUsage)
      .leftJoin(user, eq(user.id, aiUsage.userId))
      .where(gte(aiUsage.day, since))
      .groupBy(aiUsage.userId, user.name, user.email)
      .orderBy(desc(sql`coalesce(sum(${aiUsage.costMicros}),0)`), desc(sql`count(*)`))
      .limit(20),
  ]);
  return {
    since,
    byModel,
    daily: daily.map((d) => ({ day: d.day, source: d.source, calls: Number(d.calls), tokens: Number(d.tokens), usd: Number(d.micros) / 1e6 })),
    top: top.map((t) => ({ userId: t.userId, name: t.name ?? "", email: t.email ?? "", calls: Number(t.calls), tokens: Number(t.tokens), usd: Number(t.micros) / 1e6, ownCalls: Number(t.own) })),
  };
}

/** a key the Agent SDK accepts: ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN (gateways / proxies, with ANTHROPIC_BASE_URL) */
const agentKey = () => process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || "";
/** The server can talk to Claude: an API key (or, in development, the developer's Claude Code login). */
export const agentEnabled = () => !!agentKey() || process.env.NODE_ENV !== "production";
