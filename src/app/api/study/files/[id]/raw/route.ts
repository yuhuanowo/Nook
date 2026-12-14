import { studyUser } from "../../../_auth";
import { fileBytes } from "@/lib/study/library";
import { inlineType } from "@/lib/study/serve";

/** The original file, for opening or downloading. Only types that can't run anything open in the page. */
export async function GET(_req: Request, { params }: RouteContext<"/api/study/files/[id]/raw">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const got = await fileBytes(user.id, id);
  if (!got) return new Response("not found", { status: 404 });
  const inline = inlineType(got.file.mime, got.bytes);
  const name = `filename*=UTF-8''${encodeURIComponent(got.file.name)}`;
  return new Response(new Uint8Array(got.bytes), {
    headers: {
      "content-type": inline ?? "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; ${name}`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      // whatever the bytes are, this document gets no scripts, no network and no access to the site's origin
      // (a PDF is drawn by the browser's own viewer, which a sandboxed document would stop)
      ...(inline === "application/pdf" ? {} : { "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; media-src 'self'" }),
    },
  });
}
