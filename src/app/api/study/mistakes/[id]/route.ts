import { studyUser } from "../../_auth";
import { resolveMistake } from "@/lib/study/items";

/** Clear a mistake by hand (已經會了). */
export async function DELETE(_req: Request, { params }: RouteContext<"/api/study/mistakes/[id]">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  await resolveMistake(user.id, (await params).id);
  return Response.json({ ok: true });
}
