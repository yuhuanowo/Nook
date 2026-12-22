import { connection } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { findSession } from "@/lib/agent/session";
import { deleteThread, getMessages, getThread, setTitle } from "@/lib/agent/threads";
import { jsonOr } from "@/lib/http/body";

/** One conversation: its messages (any device sees the same thread). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const thread = await getThread(user.id, id);
  if (!thread) return Response.json({ thread: null, messages: [] });
  const busy = findSession({ userId: user.id, threadId: id })?.busy ?? false;
  return Response.json({ thread: { id: thread.id, title: thread.title, updatedAt: thread.updatedAt, busy }, messages: await getMessages(user.id, id) });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = z.object({ title: z.string().min(1).max(60) }).safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  await setTitle(user.id, (await ctx.params).id, body.data.title);
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  findSession({ userId: user.id, threadId: id })?.close();
  await deleteThread(user.id, id);
  return Response.json({ ok: true });
}
