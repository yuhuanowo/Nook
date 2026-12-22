import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { adminAudit, siteSettings, user } from "@/lib/db/schema";
import { adminEmails } from "./admin";

const MARKER = "adminBootstrap";

/**
 * Before, an address in NOOK_ADMIN_EMAILS was enough to be an admin. Now it must be verified, so once, at the first
 * start that has this code, the listed accounts that already exist get the "admin" role (they were admins until
 * now). The marker row makes it run a single time: an account created later with a listed address gets nothing.
 * Returns the emails that were promoted (empty when it already ran, or nobody is listed).
 */
export async function bootstrapAdmins(): Promise<string[]> {
  const db = getServerDb();
  return db.transaction(async (tx) => {
    // two servers starting together: the second waits here, then sees the marker
    await tx.execute(sql`select pg_advisory_xact_lock(7316002)`);
    const [done] = await tx.select({ key: siteSettings.key }).from(siteSettings).where(eq(siteSettings.key, MARKER));
    if (done) return [];
    const listed = adminEmails();
    const now = Date.now();
    const promoted = listed.length
      ? await tx
          .update(user)
          .set({ role: "admin" })
          .where(and(inArray(sql`lower(${user.email})`, listed), sql`${user.role} is distinct from 'admin'`, sql`coalesce(${user.banned}, false) = false`))
          .returning({ id: user.id, email: user.email })
      : [];
    for (const u of promoted)
      await tx.insert(adminAudit).values({
        id: randomUUID(),
        at: now,
        actorId: "system",
        actorEmail: "system",
        action: "admin.bootstrap",
        targetType: "user",
        targetId: u.id,
        targetLabel: u.email,
        detail: { reason: "listed in NOOK_ADMIN_EMAILS before email verification was required" },
      });
    await tx.insert(siteSettings).values({ key: MARKER, value: { at: now, promoted: promoted.length }, updatedAt: now, updatedBy: "system" });
    return promoted.map((u) => u.email);
  });
}
