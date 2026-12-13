import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { listAudit } from "@/lib/admin/audit";

export async function GET(req: Request) {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  const u = new URL(req.url);
  const before = Number(u.searchParams.get("before")) || undefined;
  return Response.json({ entries: await listAudit(Number(u.searchParams.get("limit")) || 100, before) });
}
