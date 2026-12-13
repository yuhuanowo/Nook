import { getUser } from "./session";

/*
 * Admins are listed in NOOK_ADMIN_EMAILS (comma-separated, case-insensitive), checked on the
 * server only. Nothing in the browser decides who is an admin.
 */

export const adminEmails = () =>
  (process.env.NOOK_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export function isAdmin(user: { email?: string | null } | null | undefined): boolean {
  const e = user?.email?.trim().toLowerCase();
  return !!e && adminEmails().includes(e);
}

/** For admin routes: the admin, or the response to send (401 signed out, 403 not an admin). */
export async function requireAdmin(): Promise<{ id: string; email: string } | Response> {
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return Response.json({ error: "forbidden" }, { status: 403 });
  return { id: user.id, email: user.email };
}
