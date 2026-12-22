import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { patchMessage } from "@/lib/agent/threads";
import { jsonOr } from "@/lib/http/body";

/** Small changes to a stored message: a step taken back (undo), feedback. */
const Patch = z.object({
  undone: z.string().max(128).optional(),
  feedback: z.enum(["positive", "negative"]).nullable().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string; mid: string }> }) {
  const user = await getUser().catch(() => null);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = Patch.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const { id, mid } = await ctx.params;
  const { getMessages } = await import("@/lib/agent/threads");
  const msg = (await getMessages(user.id, id)).find((m) => m.id === mid);
  if (!msg) return Response.json({ error: "not-found" }, { status: 404 });
  const patch: Record<string, unknown> = {};
  if (body.data.undone) patch.steps = (msg.data.steps ?? []).map((s) => (s.id === body.data.undone ? { ...s, undone: true } : s));
  if (body.data.feedback !== undefined) patch.feedback = body.data.feedback ?? undefined;
  return Response.json({ data: await patchMessage(user.id, id, mid, patch) });
}
