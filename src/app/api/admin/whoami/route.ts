import { connection } from "next/server";
import { requireAdmin } from "@/app/admin/_auth";

/** Whether the signed-in person is an admin (for the account menu's /admin link). Never 403s. */
export async function GET() {
  await connection();
  return Response.json({ admin: !!(await requireAdmin()) }, { headers: { "cache-control": "no-store" } });
}
