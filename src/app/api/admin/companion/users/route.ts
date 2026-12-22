import { connection } from "next/server";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/admin";
import { getServerDb } from "@/lib/db/server";
import { agentUsage, user, userAiSettings } from "@/lib/db/schema";
import { loadSite } from "@/lib/agent/site";

/** People (search ?q= by name or email), with their limits, own-key use (never the key) and today's turns. */
export async function GET(req: Request) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  const today = new Date().toISOString().slice(0, 10);
  const site = await loadSite();
  const rows = await getServerDb()
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      limitTurns: userAiSettings.limitTurns,
      limitUsd: userAiSettings.limitUsd,
      blocked: userAiSettings.blocked,
      ownKey: sql<boolean>`${userAiSettings.ownKey} is not null`,
      useOwn: userAiSettings.useOwn,
      turnsToday: agentUsage.count,
      usdToday: agentUsage.costMicros,
    })
    .from(user)
    .leftJoin(userAiSettings, eq(userAiSettings.userId, user.id))
    .leftJoin(agentUsage, and(eq(agentUsage.userId, user.id), eq(agentUsage.day, today)))
    .where(q ? or(ilike(user.name, `%${q}%`), ilike(user.email, `%${q}%`)) : undefined)
    .orderBy(desc(sql`coalesce(${agentUsage.count}, 0)`), desc(user.createdAt))
    .limit(50);
  return Response.json({
    defaults: { turns: site.dailyTurns, usd: site.dailyUsd },
    users: rows.map((r) => ({ ...r, ownKey: !!r.ownKey, useOwn: !!r.useOwn, blocked: !!r.blocked, turnsToday: r.turnsToday ?? 0, usdToday: (r.usdToday ?? 0) / 1e6 })),
  });
}
