import { connection } from "next/server";
import { audit } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/auth/admin";
import { getServerDb } from "@/lib/db/server";
import { user, userAiSettings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { jsonOr } from "@/lib/http/body";

/** One person's overrides: { limitTurns, limitUsd } (null = the site default), { blocked }. */
export async function PATCH(req: Request, { params }: RouteContext<"/api/admin/companion/users/[id]">) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const { id } = await params;
  const b = (await jsonOr(req, {})) as { limitTurns?: number | null; limitUsd?: number | null; blocked?: boolean };
  const set: Partial<typeof userAiSettings.$inferInsert> = { updatedAt: Date.now() };
  if ("limitTurns" in b) set.limitTurns = b.limitTurns == null ? null : Math.max(0, Math.min(10_000, Math.round(b.limitTurns)));
  if ("limitUsd" in b) set.limitUsd = b.limitUsd == null ? null : Math.max(0, Math.min(1000, b.limitUsd));
  if ("blocked" in b) set.blocked = !!b.blocked;
  await getServerDb()
    .insert(userAiSettings)
    .values({ userId: id, ...set, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: userAiSettings.userId, set });
  const [who] = await getServerDb().select({ email: user.email }).from(user).where(eq(user.id, id));
  await audit(admin, { action: "companion.limits", targetType: "quota", targetId: id, targetLabel: who?.email ?? null, detail: b as Record<string, unknown> });
  return Response.json({ ok: true });
}
