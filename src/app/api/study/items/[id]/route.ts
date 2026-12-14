import { studyUser } from "../../_auth";
import { deleteItem, getItem, lastAttempt, saveDoc } from "@/lib/study/items";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";

/** One note, pack or quiz. A quiz comes without its answers until it has been answered once. */
export async function GET(req: Request, { params }: RouteContext<"/api/study/items/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const it = await getItem(user.id, (await params).id);
  if (!it) return Response.json({ error: apiMessage(await requestLang(req), "study.notFound") }, { status: 404 });
  if (it.kind !== "quiz") return Response.json({ item: it });
  const last = await lastAttempt(user.id, it.id);
  // the answer key stays on the server until there is an attempt to show it against
  const questions = (it.questions ?? []).map((q) => (last ? q : { id: q.id, type: q.type, prompt: q.prompt, ...(q.choices ? { choices: q.choices } : {}), ...(q.source ? { source: q.source } : {}) }));
  return Response.json({ item: { ...it, questions }, last });
}

/** Rename or edit a note or pack ({ title?, body? }). */
export async function PATCH(req: Request, { params }: RouteContext<"/api/study/items/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const it = await getItem(user.id, (await params).id);
  if (!it || it.kind === "quiz") return Response.json({ error: apiMessage(await requestLang(req), "study.notFound") }, { status: 404 });
  const b = (await jsonOr(req, {}, 1024 * 1024)) as { title?: string; body?: string };
  return Response.json({
    item: await saveDoc(user.id, { id: it.id, kind: it.kind, title: b.title?.trim() || it.title, body: b.body ?? it.body, subjectId: it.subjectId, sources: it.sources, threadId: it.threadId }),
  });
}

export async function DELETE(_req: Request, { params }: RouteContext<"/api/study/items/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  await deleteItem(user.id, (await params).id);
  return Response.json({ ok: true });
}
