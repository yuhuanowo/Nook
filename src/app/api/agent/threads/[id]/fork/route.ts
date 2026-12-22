import { forkSession } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { workspaceDir } from "@/lib/agent/workspace";
import { postgresSessionStore } from "@/lib/agent/session-store";
import { copyThread, getMessages, getThread } from "@/lib/agent/threads";
import { jsonOr } from "@/lib/http/body";

/** "Branch from here": a new thread (and a forked SDK session) that ends at one of the companion's replies. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = z.object({ messageId: z.string().max(64) }).safeParse(await jsonOr(req, null));
  const lang = await requestLang(req);
  if (!body.success) return Response.json({ error: apiMessage(lang, "invalidBody") }, { status: 400 });
  const { id } = await ctx.params;
  const thread = await getThread(user.id, id);
  const msg = (await getMessages(user.id, id)).find((m) => m.id === body.data.messageId);
  if (!thread?.sessionId || !msg?.data.sdkUuid) return Response.json({ error: apiMessage(lang, "agent.forkNotAllowed") }, { status: 409 });
  const title = apiMessage(lang, "agent.forkTitle", { title: thread.title || apiMessage(lang, "agent.untitled") });
  const forked = await forkSession(thread.sessionId, { upToMessageId: msg.data.sdkUuid, dir: workspaceDir({ userId: user.id, key: "" }), sessionStore: postgresSessionStore(user.id), title });
  const newId = crypto.randomUUID();
  await copyThread(user.id, id, msg.id, newId, forked.sessionId, title);
  return Response.json({ threadId: newId });
}
