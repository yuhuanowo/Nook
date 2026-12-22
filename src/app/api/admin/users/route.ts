import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { listUsers, type UserSort } from "@/lib/admin/data";

export async function GET(req: Request) {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  const u = new URL(req.url);
  const sort = (u.searchParams.get("sort") ?? "created") as UserSort;
  const dir = u.searchParams.get("dir") === "asc" ? "asc" : "desc";
  return Response.json({ users: await listUsers(u.searchParams.get("q") ?? "", sort, dir) });
}
