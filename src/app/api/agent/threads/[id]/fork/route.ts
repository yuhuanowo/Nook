import { forkSession } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { agentDirs } from "@/lib/agent/env";
import { postgresSessionStore } from "@/lib/agent/session-store";
import { copyThread, getMessages, getThread } from "@/lib/agent/threads";

/** "Branch from here": a new thread (and a forked SDK session) that ends at one of the companion's replies. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = z.object({ messageId: z.string().max(64) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const { id } = await ctx.params;
  const thread = await getThread(user.id, id);
  const msg = (await getMessages(user.id, id)).find((m) => m.id === body.data.messageId);
  if (!thread?.sessionId || !msg?.data.sdkUuid) return Response.json({ error: "這則回覆不能分岔（太舊或還沒存好）。" }, { status: 409 });
  const forked = await forkSession(thread.sessionId, { upToMessageId: msg.data.sdkUuid, dir: agentDirs().cwd, sessionStore: postgresSessionStore(), title: `${thread.title || "對話"}（分岔）` });
  const newId = crypto.randomUUID();
  await copyThread(user.id, id, msg.id, newId, forked.sessionId, `${thread.title || "對話"}（分岔）`);
  return Response.json({ threadId: newId });
}
