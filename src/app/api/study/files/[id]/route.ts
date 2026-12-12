import { studyUser } from "../../_auth";
import { deleteFile, getFile, LibraryError, moveFile, readPages } from "@/lib/study/library";

/** One file; with ?from=&to= also its text for those pages. */
export async function GET(req: Request, { params }: RouteContext<"/api/study/files/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const s = new URL(req.url).searchParams;
  const file = await getFile(user.id, id);
  if (!file) return Response.json({ error: "找不到這個檔案" }, { status: 404 });
  if (!s.has("from")) return Response.json({ file });
  try {
    const from = Math.max(1, Number(s.get("from")) || 1);
    return Response.json({ ...(await readPages(user.id, id, from, Math.max(from, Number(s.get("to")) || from + 4), 60_000)), file });
  } catch (e) {
    if (e instanceof LibraryError) return Response.json({ error: e.message }, { status: 404 });
    throw e;
  }
}

/** Move it to another subject ({ subjectId }). */
export async function PATCH(req: Request, { params }: RouteContext<"/api/study/files/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { subjectId?: string | null };
  await moveFile(user.id, id, body.subjectId || null);
  return Response.json({ file: await getFile(user.id, id) });
}

export async function DELETE(_req: Request, { params }: RouteContext<"/api/study/files/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  await deleteFile(user.id, id);
  return Response.json({ ok: true });
}
