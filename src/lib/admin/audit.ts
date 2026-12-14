import { randomUUID } from "node:crypto";
import { desc, lt } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { adminAudit } from "@/lib/db/schema";

export interface AuditInput {
  action: string;
  targetType: "user" | "session" | "room" | "group" | "friendship" | "file" | "job" | "settings" | "quota" | "scene";
  targetId?: string | null;
  targetLabel?: string | null;
  detail?: Record<string, unknown>;
}

/** Record one admin action. Never throws: a failed audit write must not undo the action it describes. */
export async function audit(actor: { id: string; email: string }, a: AuditInput) {
  try {
    await getServerDb()
      .insert(adminAudit)
      .values({
        id: randomUUID(),
        at: Date.now(),
        actorId: actor.id,
        actorEmail: actor.email,
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId ?? null,
        targetLabel: a.targetLabel ?? null,
        detail: a.detail ?? null,
      });
  } catch (e) {
    console.error("[nook admin] audit write failed", e instanceof Error ? e.message : e);
  }
}

/** Newest first; `before` pages back. */
export async function listAudit(limit = 100, before?: number) {
  const db = getServerDb();
  const q = db.select().from(adminAudit);
  return (before ? q.where(lt(adminAudit.at, before)) : q).orderBy(desc(adminAudit.at)).limit(Math.min(500, limit));
}
