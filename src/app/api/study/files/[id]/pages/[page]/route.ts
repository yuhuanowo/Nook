import { studyUser } from "../../../../_auth";
import { pagePicture } from "@/lib/study/page-views";

/** A page of one of the person's PDFs as a picture (?crop=left,top,right,bottom in percent): the figures in their notes. */
export async function GET(req: Request, { params }: RouteContext<"/api/study/files/[id]/pages/[page]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { id, page } = await params;
  const jpeg = await pagePicture(user.id, id, Number(page), new URL(req.url).searchParams.get("crop"));
  if (!jpeg) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(jpeg), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
}
