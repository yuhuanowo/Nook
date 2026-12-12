import { and, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { agentUsage } from "@/lib/db/schema";

/** Each signed-in person gets this many main-model turns a day (UTC). */
export const DAILY_LIMIT = Number(process.env.NOOK_AGENT_DAILY_LIMIT || 40);
/** …and at most this much spend a day, from the SDK's own cost reports (0 = no money cap). */
export const DAILY_USD = Number(process.env.NOOK_AGENT_DAILY_USD || 0.5);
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

export const usedToday = async (userId: string) => (await usage(userId)).turns;

/** Is there budget left for one more main-model turn? */
export async function canTakeTurn(userId: string) {
  const u = await usage(userId);
  if (u.turns >= DAILY_LIMIT) return { ok: false as const, why: `今天的 ${DAILY_LIMIT} 次用完了，明天再聊。` };
  if (DAILY_USD > 0 && u.usd >= DAILY_USD) return { ok: false as const, why: "今天的用量到上限了，明天再聊。" };
  return { ok: true as const };
}

/** Count one turn (and later its cost). */
export async function takeTurn(userId: string) {
  const [row] = await getServerDb()
    .insert(agentUsage)
    .values({ userId, day: today(), count: 1 })
    .onConflictDoUpdate({ target: [agentUsage.userId, agentUsage.day], set: { count: sql`${agentUsage.count} + 1` } })
    .returning({ count: agentUsage.count });
  return row.count <= DAILY_LIMIT;
}

export async function addCost(userId: string, usd: number, nudge = false) {
  const micros = Math.max(0, Math.round(usd * 1e6));
  await getServerDb()
    .insert(agentUsage)
    .values({ userId, day: today(), count: 0, costMicros: micros, nudges: nudge ? 1 : 0 })
    .onConflictDoUpdate({
      target: [agentUsage.userId, agentUsage.day],
      set: { costMicros: sql`${agentUsage.costMicros} + ${micros}`, ...(nudge ? { nudges: sql`${agentUsage.nudges} + 1` } : {}) },
    });
}

/** a key the Agent SDK accepts: ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN (gateways / proxies, with ANTHROPIC_BASE_URL) */
export const agentKey = () => process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || "";
/** The server can talk to Claude: an API key (or, in development, the developer's Claude Code login). */
export const agentEnabled = () => !!agentKey() || process.env.NODE_ENV !== "production";
