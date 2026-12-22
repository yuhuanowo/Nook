import { getUser } from "./session";

/*
 * Admins: the "admin" role, or an address in NOOK_ADMIN_EMAILS (comma-separated, case-insensitive) that is
 * verified. Checked on the server only. Nothing in the browser decides who is an admin.
 */

export const adminEmails = () =>
  (process.env.NOOK_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const isListedEmail = (email: string | null | undefined) => {
  const e = email?.trim().toLowerCase();
  return !!e && adminEmails().includes(e);
};

/**
 * An admin has the "admin" role (given in /admin, by scripts/grant-admin.mjs, or once at upgrade), or is listed in
 * NOOK_ADMIN_EMAILS with an address the identity provider has verified. A listed but unverified address (anyone can
 * type one into the password form) proves nothing. Banned people never are.
 */
export function isAdmin(user: { email?: string | null; role?: string | null; banned?: boolean | null; emailVerified?: boolean | null } | null | undefined): boolean {
  if (!user || user.banned) return false;
  if (user.role === "admin") return true;
  return user.emailVerified === true && isListedEmail(user.email);
}

/** For admin routes: the admin, or the response to send (401 signed out, 403 not an admin). */
export async function requireAdmin(): Promise<{ id: string; email: string } | Response> {
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return Response.json({ error: "forbidden" }, { status: 403 });
  return { id: user.id, email: user.email };
}
