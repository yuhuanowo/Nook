import { studyUser } from "@/app/api/study/_auth";
import { readCappedForm } from "@/lib/http/body";
import { FILE_LIMIT, listWorkspace, putWorkspaceFile, TOTAL_LIMIT, workspaceDir, WorkspaceError } from "@/lib/agent/workspace";

/** The companion's workspace: what's in it (and how full it is). */
export async function GET() {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const files = await listWorkspace(user.id);
  return Response.json({ files, used: files.reduce((n, f) => n + f.size, 0), limit: TOTAL_LIMIT });
}

/** Put a file into it (multipart: file, and optionally the folder to put it in). */
export async function POST(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  // read no further than one file's limit (plus the form's own lines), not the whole body first
  const form = await readCappedForm(req, FILE_LIMIT + 256 * 1024).catch(() => null);
  if (form === "too-big") return Response.json({ error: "too-large" }, { status: 413 });
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "file missing" }, { status: 400 });
  const folder = String(form?.get("folder") ?? "").replace(/^\/+|\/+$/g, "");
  try {
    const saved = await putWorkspaceFile(user.id, folder ? `${folder}/${file.name}` : file.name, Buffer.from(await file.arrayBuffer()), { dir: workspaceDir({ userId: user.id, key: "" }) });
    return Response.json({ file: saved });
  } catch (e) {
    if (e instanceof WorkspaceError) return Response.json({ error: e.code }, { status: e.code === "bad-path" ? 400 : 413 });
    throw e;
  }
}
