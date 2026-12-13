import { connection } from "next/server";
import { withUserCreds } from "@/lib/agent/with-user";
import { getUser } from "@/lib/auth/session";
import { distillStale } from "@/lib/agent/distill";
import { listThreads } from "@/lib/agent/threads";

/** Your conversations with the companion (newest first). Opening the list also distils the ones that went quiet. */
async function handleGET(req: Request) {
  await connection();
  if (!process.env.DATABASE_URL) return Response.json({ threads: [] });
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const tz = Number(new URL(req.url).searchParams.get("tz") ?? 480);
  distillStale(user.id, Number.isFinite(tz) ? tz : 480);
  return Response.json({ threads: await listThreads(user.id) });
}

export const GET = withUserCreds(handleGET);
