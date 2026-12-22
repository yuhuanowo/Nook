import { studyUser } from "@/app/api/study/_auth";
import { deleteWorkspaceFile, readWorkspaceFile, workspaceDir } from "@/lib/agent/workspace";

const pathOf = (req: Request) => new URL(req.url).searchParams.get("path") ?? "";

/** One file of the workspace, to download (or ?inline=1 to view a PDF or a picture in the browser). */
export async function GET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const f = await readWorkspaceFile(user.id, pathOf(req));
  if (!f) return Response.json({ error: "not found" }, { status: 404 });
  const name = f.path.split("/").pop() ?? "file";
  // only kinds a browser shows safely are opened in place; anything else (an .html the companion wrote) downloads
  const inline = new URL(req.url).searchParams.get("inline") === "1" && /^(application\/pdf|image\/(png|jpeg|webp)|text\/plain)/.test(f.mime);
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "content-type": f.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function DELETE(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const ok = await deleteWorkspaceFile(user.id, pathOf(req), { dir: workspaceDir({ userId: user.id, key: "" }) });
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}
