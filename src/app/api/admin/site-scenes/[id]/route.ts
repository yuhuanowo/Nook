import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { audit } from "@/lib/admin/audit";
import { removeScene } from "@/lib/scene-packs/server";

/** Delete a scene and its files. A person who had it chosen sees the default scene again. */
export async function DELETE(_req: Request, { params }: RouteContext<"/api/admin/site-scenes/[id]">) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const { id } = await params;
  const r = await removeScene(id);
  if (!r.ok) return Response.json({ ok: false, error: r.code, detail: r.detail }, { status: 404 });
  await audit(actor, { action: "siteScene.delete", targetType: "scene", targetId: id, targetLabel: id });
  return Response.json({ ok: true });
}
