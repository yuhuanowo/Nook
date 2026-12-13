import { connection } from "next/server";
import { withUserCreds } from "@/lib/agent/with-user";
import { deleteEpisode, forget, openFollowups, readMemory, recentEpisodes } from "@/lib/agent/memory";
import { deletePlan, getPlan, planStatus } from "@/lib/agent/plans";
import { getUser } from "@/lib/auth/session";

/** The student can see, and erase, everything the companion keeps about them: facts, episodes, the plan, follow-ups. */
async function handleGET(req: Request) {
  await connection(); // per request, never the build-time answer
  if (!process.env.DATABASE_URL) return Response.json({ items: [], episodes: [], plan: null, followups: [] });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await everything(user.id, new URL(req.url).searchParams.get("today") ?? new Date().toISOString().slice(0, 10)));
}

async function everything(userId: string, today: string) {
  const [items, episodes, plan, followups] = await Promise.all([readMemory(userId), recentEpisodes(userId, 30), getPlan(userId), openFollowups(userId)]);
  return { items, episodes, plan: plan ? { ...planStatus(plan, today), days: plan.days } : null, followups };
}

/** ?key= one fact · ?episode= one episode · ?plan=1 the plan · nothing: forget it all. */
export async function DELETE(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  if (q.get("key")) await forget(user.id, q.get("key")!);
  else if (q.get("episode")) await deleteEpisode(user.id, q.get("episode")!);
  else if (q.get("plan")) await deletePlan(user.id);
  else {
    await forget(user.id);
    await deleteEpisode(user.id);
    await deletePlan(user.id);
  }
  return Response.json(await everything(user.id, q.get("today") ?? new Date().toISOString().slice(0, 10)));
}

export const GET = withUserCreds(handleGET);
