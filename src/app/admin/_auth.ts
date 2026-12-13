import { adminEmails, isAdmin } from "@/lib/auth/admin";
import { getUser } from "@/lib/auth/session";

/* One rule for who is an admin: src/lib/auth/admin.ts. These are the /admin console's helpers on top of it. */

export { adminEmails };
export const isAdminUser = isAdmin;

export type AdminUser = { id: string; email: string; name: string };

/** The signed-in admin, or null (not signed in, or not an admin). Every admin console API starts here. */
export async function requireAdmin(): Promise<AdminUser | null> {
  if (!process.env.DATABASE_URL) return null;
  const u = await getUser().catch(() => null);
  return u && isAdmin(u) ? { id: u.id, email: u.email, name: u.name } : null;
}

/** 403 for anyone who isn't an admin (APIs); pages use notFound() instead. */
export const forbidden = () => Response.json({ error: "forbidden" }, { status: 403 });
