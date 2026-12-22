import { randomBytes } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { closeRoom } from "@/lib/rooms/hub";
import { purgeUserTranscripts } from "@/lib/agent/disk";
import { deleteFile, retryFile } from "@/lib/study/library";
import { getAuth } from "@/lib/auth/server";
import { resetPageUrl } from "@/lib/auth/mail-flows";
import { audit } from "./audit";
import type { AdminUser } from "@/app/admin/_auth";
import { logFailure } from "@/lib/log";

/*
 * Everything an admin can change, validated and audited. Each returns { ok } or { ok: false, error }
 * where `error` is a key in the api catalogue (api.admin.*); the route turns it into text in the request's language.
 */

type Result = { ok: true; url?: string } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

export const UserAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("revokeSession"), sessionId: z.string().min(1) }),
  z.object({ action: z.literal("revokeAll") }),
  z.object({ action: z.literal("ban"), reason: z.string().trim().max(200).optional(), days: z.number().int().min(1).max(3650).optional() }),
  z.object({ action: z.literal("unban") }),
  z.object({ action: z.literal("setRole"), role: z.enum(["user", "admin"]) }),
  z.object({ action: z.literal("resetQuota") }),
  z.object({ action: z.literal("resetLink") }),
  z.object({ action: z.literal("delete"), confirm: z.string() }),
]);

/** `origin` is the address people open Nook at (for links an admin hands over). */
export async function userAction(actor: AdminUser, userId: string, a: z.infer<typeof UserAction>, origin = process.env.BETTER_AUTH_URL || "http://localhost:3000"): Promise<Result> {
  const db = getServerDb();
  const [u] = await db.select({ id: s.user.id, email: s.user.email, name: s.user.name }).from(s.user).where(eq(s.user.id, userId));
  if (!u) return fail("admin.userNotFound");
  const self = u.id === actor.id;
  const target = { targetType: "user" as const, targetId: u.id, targetLabel: u.email };
  switch (a.action) {
    case "revokeSession": {
      await db.delete(s.session).where(and(eq(s.session.id, a.sessionId), eq(s.session.userId, u.id)));
      await audit(actor, { action: "session.revoke", ...target, detail: { sessionId: a.sessionId } });
      return { ok: true };
    }
    case "revokeAll": {
      await db.delete(s.session).where(eq(s.session.userId, u.id));
      await audit(actor, { action: "session.revokeAll", ...target });
      return { ok: true };
    }
    case "ban": {
      if (self) return fail("admin.cantSuspendSelf");
      const banExpires = a.days ? new Date(Date.now() + a.days * 86_400_000) : null;
      await db
        .update(s.user)
        .set({ banned: true, banReason: a.reason || null, banExpires })
        .where(eq(s.user.id, u.id));
      // signed out everywhere now; the admin plugin refuses new sign-ins while banned
      await db.delete(s.session).where(eq(s.session.userId, u.id));
      await audit(actor, { action: "user.ban", ...target, detail: { reason: a.reason ?? null, days: a.days ?? null } });
      return { ok: true };
    }
    case "unban": {
      await db.update(s.user).set({ banned: false, banReason: null, banExpires: null }).where(eq(s.user.id, u.id));
      await audit(actor, { action: "user.unban", ...target });
      return { ok: true };
    }
    case "setRole": {
      if (self) return fail("admin.cantChangeOwnRole");
      await db.update(s.user).set({ role: a.role }).where(eq(s.user.id, u.id));
      await audit(actor, { action: "user.setRole", ...target, detail: { role: a.role } });
      return { ok: true };
    }
    case "resetQuota": {
      const day = new Date().toISOString().slice(0, 10);
      await db.delete(s.agentUsage).where(and(eq(s.agentUsage.userId, u.id), eq(s.agentUsage.day, day)));
      await audit(actor, { action: "quota.reset", ...target, detail: { day } });
      return { ok: true };
    }
    case "resetLink": {
      // the same one-hour, single-use token Better Auth mails for "forgot password", made by hand: the admin gives the
      // link to the person (it is shown once and kept nowhere; the audit log records that it was made, not the link)
      const token = randomBytes(24).toString("base64url");
      const created = await (await getAuth().$context).internalAdapter.createVerificationValue({ value: u.id, identifier: `reset-password:${token}`, expiresAt: new Date(Date.now() + 3_600_000) });
      if (!created) return fail("admin.userNotFound");
      await audit(actor, { action: "user.resetLink", ...target, detail: { minutes: 60 } });
      return { ok: true, url: resetPageUrl(origin, token) };
    }
    case "delete": {
      if (self) return fail("admin.cantDeleteSelf");
      if (a.confirm.trim().toLowerCase() !== u.email.toLowerCase()) return fail("admin.confirmMismatch");
      await purgeUserTranscripts(u.id).catch(logFailure(`deleting the companion transcripts of deleted account ${u.id} (remove them by hand)`, "error"));
      await db.delete(s.user).where(eq(s.user.id, u.id));
      await audit(actor, { action: "user.delete", ...target, detail: { name: u.name } });
      return { ok: true };
    }
  }
}

export const CommunityAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("closeRoom"), code: z.string().min(1).max(20) }),
  z.object({ action: z.literal("deleteGroup"), id: z.string().min(1) }),
  z.object({ action: z.literal("removeFriendship"), userId: z.string().min(1), friendId: z.string().min(1) }),
]);

export async function communityAction(actor: AdminUser, a: z.infer<typeof CommunityAction>): Promise<Result> {
  const db = getServerDb();
  switch (a.action) {
    case "closeRoom": {
      if (!closeRoom(a.code)) return fail("admin.roomGone");
      await audit(actor, { action: "room.close", targetType: "room", targetId: a.code, targetLabel: a.code });
      return { ok: true };
    }
    case "deleteGroup": {
      const [g] = await db.select({ name: s.groups.name }).from(s.groups).where(eq(s.groups.id, a.id));
      if (!g) return fail("admin.groupNotFound");
      await db.delete(s.groups).where(eq(s.groups.id, a.id));
      await audit(actor, { action: "group.delete", targetType: "group", targetId: a.id, targetLabel: g.name });
      return { ok: true };
    }
    case "removeFriendship": {
      const both = or(and(eq(s.friendships.userId, a.userId), eq(s.friendships.friendId, a.friendId)), and(eq(s.friendships.userId, a.friendId), eq(s.friendships.friendId, a.userId)));
      await db.delete(s.friendships).where(both);
      await audit(actor, { action: "friendship.remove", targetType: "friendship", targetId: `${a.userId}:${a.friendId}` });
      return { ok: true };
    }
  }
}

export const StorageAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retry"), fileId: z.string().min(1) }),
  z.object({ action: z.literal("delete"), fileId: z.string().min(1) }),
]);

export async function storageAction(actor: AdminUser, a: z.infer<typeof StorageAction>): Promise<Result> {
  const db = getServerDb();
  const [f] = await db.select({ userId: s.studyFiles.userId, name: s.studyFiles.name }).from(s.studyFiles).where(eq(s.studyFiles.id, a.fileId));
  if (!f) return fail("admin.fileNotFound");
  if (a.action === "retry") {
    if (!(await retryFile(f.userId, a.fileId))) return fail("admin.fileContentGone");
    await audit(actor, { action: "file.retry", targetType: "file", targetId: a.fileId, targetLabel: f.name });
  } else {
    await deleteFile(f.userId, a.fileId);
    await audit(actor, { action: "file.delete", targetType: "file", targetId: a.fileId, targetLabel: f.name });
  }
  return { ok: true };
}
