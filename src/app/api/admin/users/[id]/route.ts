import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { userDetail } from "@/lib/admin/data";
import { UserAction, userAction } from "@/lib/admin/actions";
import { actionResponse } from "@/app/api/admin/_result";
import { jsonOr } from "@/lib/http/body";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/users/[id]">) {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  const d = await userDetail((await ctx.params).id);
  return d ? Response.json(d) : Response.json({ error: "not-found" }, { status: 404 });
}

export async function POST(req: Request, ctx: RouteContext<"/api/admin/users/[id]">) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const body = UserAction.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const r = await userAction(actor, (await ctx.params).id, body.data, process.env.BETTER_AUTH_URL || new URL(req.url).origin);
  return actionResponse(req, r);
}
