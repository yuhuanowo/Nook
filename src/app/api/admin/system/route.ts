import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { system } from "@/lib/admin/data";
import { requestLang } from "@/i18n/server";

export async function GET(req: Request) {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  return Response.json(await system(await requestLang(req)));
}
