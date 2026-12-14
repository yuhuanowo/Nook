import { connection } from "next/server";
import { z } from "zod";
import { dueFollowups, finishFollowup } from "@/lib/agent/memory";
import { getUser } from "@/lib/auth/session";
import { jsonOr } from "@/lib/http/body";

/** Follow-ups the companion set that are due now (the page's observer turns them into a moment). */
export async function GET() {
  await connection();
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (!user) return Response.json({ due: [] });
  return Response.json({ due: await dueFollowups(user.id) });
}

export async function POST(req: Request) {
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = z.object({ id: z.string().max(64) }).safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  await finishFollowup(user.id, body.data.id);
  return Response.json({ ok: true });
}
