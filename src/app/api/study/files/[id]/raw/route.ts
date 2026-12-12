import { studyUser } from "../../../_auth";
import { fileBytes } from "@/lib/study/library";

/** The original file, for opening or downloading. */
export async function GET(_req: Request, { params }: RouteContext<"/api/study/files/[id]/raw">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  const got = await fileBytes(user.id, id);
  if (!got) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(got.bytes), {
    headers: {
      "content-type": got.file.mime,
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(got.file.name)}`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
