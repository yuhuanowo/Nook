import { studyUser } from "../../_auth";
import { deleteSource } from "@/lib/study/sources";

/** Remove a kept source (and its searchable text). */
export async function DELETE(_req: Request, { params }: RouteContext<"/api/study/sources/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  await deleteSource(user.id, (await params).id);
  return Response.json({ ok: true });
}
