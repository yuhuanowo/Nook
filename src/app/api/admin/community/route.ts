import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { community } from "@/lib/admin/data";
import { CommunityAction, communityAction } from "@/lib/admin/actions";
import { actionResponse } from "@/app/api/admin/_result";

export async function GET() {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  return Response.json(await community());
}

export async function POST(req: Request) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const body = CommunityAction.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const r = await communityAction(actor, body.data);
  return actionResponse(req, r);
}
