import { EditSchema } from "@/lib/scenes/schema";
import { deleteScene, editScene } from "@/lib/scenes/server";
import { failed, sceneUser, validId } from "../_auth";

/** Change a scene's metadata; the later updatedAt wins, and the answer is the scene as it now stands. */
export async function PATCH(req: Request, { params }: RouteContext<"/api/scenes/[id]">) {
  const user = await sceneUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!validId(id)) return Response.json({ error: "notFound" }, { status: 404 });
  const body = EditSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "bad" }, { status: 400 });
  const r = await editScene(user.id, id, body.data);
  return r.ok ? Response.json({ scene: r.scene }) : failed(r);
}

/** Delete a scene: it stays as a marker so the person's other devices drop it too. */
export async function DELETE(_req: Request, { params }: RouteContext<"/api/scenes/[id]">) {
  const user = await sceneUser();
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!validId(id)) return Response.json({ error: "notFound" }, { status: 404 });
  const r = await deleteScene(user.id, id);
  return r.ok ? Response.json({ scene: r.scene }) : failed(r);
}
