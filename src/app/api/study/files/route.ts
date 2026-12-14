import { studyUser } from "../_auth";
import { withUserCreds } from "@/lib/agent/with-user";
import { addFile, LibraryError, listFiles, usedBytes } from "@/lib/study/library";
import { MAX_FILE, MAX_TOTAL } from "@/lib/study/extract";
import { modelRoles } from "@/lib/agent/roles";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { localizeFile } from "@/lib/study/codes";
import { libraryText } from "../_errors";
import { declaredTooLarge } from "@/lib/http/body";

/** The subject folders: every file (or one subject's with ?subject=id, ?subject= for 未分類), and how full they are. */
async function handleGET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const s = new URL(req.url).searchParams;
  const subject = s.has("subject") ? s.get("subject") || null : undefined;
  const lang = await requestLang(req);
  const roles = await modelRoles();
  const has = (r: string) => !!roles.find((x) => x.role === r)?.model;
  return Response.json({
    files: (await listFiles(user.id, subject)).map((f) => localizeFile(lang, f)),
    used: await usedBytes(user.id),
    limits: { file: MAX_FILE, total: MAX_TOTAL },
    can: { ocr: has("vision") ? "model" : "local", ocrModel: roles.find((x) => x.role === "vision")?.label ?? null, semantic: has("embedding"), transcribe: has("transcription") },
  });
}

/** Upload one file (multipart: file, subjectId?, threadId?). Reading it continues in the background. */
async function handlePOST(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const lang = await requestLang(req);
  // formData() reads the whole body into memory: refuse by the declared size first (a little over MAX_FILE for the other fields)
  if (declaredTooLarge(req, MAX_FILE + 256 * 1024)) return Response.json({ error: apiMessage(lang, "study.tooBig", { max: MAX_FILE / 1024 / 1024 }), code: "too-big" }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: apiMessage(lang, "study.noFile") }, { status: 400 });
  if (file.size > MAX_FILE) return Response.json({ error: apiMessage(lang, "study.tooBig", { max: MAX_FILE / 1024 / 1024 }), code: "too-big" }, { status: 413 });
  try {
    const row = await addFile(user.id, {
      name: file.name || apiMessage(lang, "study.untitledFile"),
      mime: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
      subjectId: (form!.get("subjectId") as string | null) || null,
      threadId: (form!.get("threadId") as string | null) || null,
    });
    return Response.json({ file: localizeFile(lang, row) });
  } catch (e) {
    if (e instanceof LibraryError) return Response.json({ error: libraryText(lang, e), code: e.code }, { status: e.code === "too-big" ? 413 : 400 });
    throw e;
  }
}

export const GET = withUserCreds(handleGET);

export const POST = withUserCreds(handlePOST);
