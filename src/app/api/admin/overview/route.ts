import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { overview } from "@/lib/admin/data";

export async function GET() {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  return Response.json(await overview());
}
