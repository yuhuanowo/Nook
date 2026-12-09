import { and, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { agentUsage } from "@/lib/db/schema";

/** Each signed-in person gets this many companion turns a day (UTC). */
export const DAILY_LIMIT = Number(process.env.NOOK_AGENT_DAILY_LIMIT || 40);
/** Signed out people can't use it unless NOOK_AGENT_REQUIRE_LOGIN=0 (then a per-IP hourly budget applies). */
export const REQUIRE_LOGIN = process.env.NOOK_AGENT_REQUIRE_LOGIN !== "0";

const today = () => new Date().toISOString().slice(0, 10);

export async function usedToday(userId: string) {
  const [row] = await getServerDb()
    .select({ count: agentUsage.count })
    .from(agentUsage)
    .where(and(eq(agentUsage.userId, userId), eq(agentUsage.day, today())));
  return row?.count ?? 0;
}

/** Count one turn; false when the day's budget is spent. */
export async function takeTurn(userId: string) {
  const day = today();
  const [row] = await getServerDb()
    .insert(agentUsage)
    .values({ userId, day, count: 1 })
    .onConflictDoUpdate({ target: [agentUsage.userId, agentUsage.day], set: { count: sql`${agentUsage.count} + 1` } })
    .returning({ count: agentUsage.count });
  return row.count <= DAILY_LIMIT;
}

/** The server can talk to Claude: an API key (or, in development, the developer's Claude Code login). */
/** a key the Agent SDK accepts: ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN (gateways / proxies, with ANTHROPIC_BASE_URL) */
export const agentKey = () => process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || "";
export const agentEnabled = () => !!agentKey() || process.env.NODE_ENV !== "production";
