import { studyUser } from "../../_auth";
import { deleteFile, getFile, LibraryError, moveFile, readPages } from "@/lib/study/library";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { localizeFile } from "@/lib/study/codes";
import { libraryText } from "../../_errors";
import { jsonOr } from "@/lib/http/body";

/** One file; with ?from=&to= also its text for those pages. */
export async function GET(req: Request, { params }: RouteContext<"/api/study/files/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const s = new URL(req.url).searchParams;
  const file = await getFile(user.id, id);
  const lang = await requestLang(req);
  if (!file) return Response.json({ error: apiMessage(lang, "study.fileNotFound") }, { status: 404 });
  if (!s.has("from")) return Response.json({ file: localizeFile(lang, file) });
  try {
    const from = Math.max(1, Number(s.get("from")) || 1);
    return Response.json({ ...(await readPages(user.id, id, from, Math.max(from, Number(s.get("to")) || from + 4), 60_000)), file: localizeFile(lang, file) });
  } catch (e) {
    if (e instanceof LibraryError) return Response.json({ error: libraryText(lang, e) }, { status: 404 });
    throw e;
  }
}

/** Move it to another subject ({ subjectId }). */
export async function PATCH(req: Request, { params }: RouteContext<"/api/study/files/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const body = (await jsonOr(req, {})) as { subjectId?: string | null };
  await moveFile(user.id, id, body.subjectId || null);
  const moved = await getFile(user.id, id);
  return Response.json({ file: moved ? localizeFile(await requestLang(req), moved) : moved });
}

export async function DELETE(_req: Request, { params }: RouteContext<"/api/study/files/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  await deleteFile(user.id, id);
  return Response.json({ ok: true });
}
