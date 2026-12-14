import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { storage } from "@/lib/admin/data";
import { StorageAction, storageAction } from "@/lib/admin/actions";
import { actionResponse } from "@/app/api/admin/_result";
import { jsonOr } from "@/lib/http/body";

export async function GET(req: Request) {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  return Response.json(await storage(new URL(req.url).searchParams.get("sort") === "size" ? "size" : "created"));
}

export async function POST(req: Request) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const body = StorageAction.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const r = await storageAction(actor, body.data);
  return actionResponse(req, r);
}
