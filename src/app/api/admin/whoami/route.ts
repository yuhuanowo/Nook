import { connection } from "next/server";
import { requireAdmin } from "@/app/admin/_auth";
import { adminEmails } from "@/lib/auth/admin";
import { getUser } from "@/lib/auth/session";

/**
 * Whether the signed-in person is an admin (for the account menu's /admin link). Never 403s.
 * `signedIn` and `listConfigured` help an owner see why /admin 404s (not signed in, or NOOK_ADMIN_EMAILS
 * not reaching the server) without revealing who the admins are.
 */
export async function GET() {
  await connection();
  const [admin, user] = await Promise.all([requireAdmin(), process.env.DATABASE_URL ? getUser().catch(() => null) : null]);
  return Response.json({ admin: !!admin, signedIn: !!user, listConfigured: adminEmails().length > 0 }, { headers: { "cache-control": "no-store" } });
}
