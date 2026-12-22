import { z } from "zod";
import { studyUser } from "@/app/api/study/_auth";
import { findSession } from "@/lib/agent/session";

const Body = z.object({ threadId: z.string().min(1).max(100) });

/**
 * Stop the companion's turn in a thread (the stop button). Closing the page doesn't stop it any more: a signed-in
 * person's turn goes on without the page, so stopping is said on purpose, from any device.
 */
export async function POST(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "threadId" }, { status: 400 });
  const stopped = findSession({ userId: user.id, threadId: body.data.threadId })?.stop() ?? false;
  return Response.json({ stopped });
}
