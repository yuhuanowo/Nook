import { z } from "zod";
import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { audit } from "@/lib/admin/audit";
import { jsonOr, readCappedForm } from "@/lib/http/body";
import { PACK_LIMITS } from "@/lib/scene-packs/limits";
import { adminScenes, importPack, reorder, setEnabled } from "@/lib/scene-packs/server";

const fail = (code: string, detail: string, status: number) => Response.json({ ok: false, error: code, detail }, { status });

/** The site's scenes with their state, for the console. */
export async function GET() {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  return Response.json(await adminScenes());
}

/** Import a pack (multipart: pack = the .zip). Adds scenes, or updates those with the same id. */
export async function POST(req: Request) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const form = await readCappedForm(req, PACK_LIMITS.zipBytes + 64 * 1024);
  if (form === "too-big") return fail("zipTooBig", `at most ${PACK_LIMITS.zipBytes} bytes`, 413);
  const file = form?.get("pack");
  if (!(file instanceof File)) return fail("noFile", "send the zip as the field 'pack'", 400);
  if (file.size > PACK_LIMITS.zipBytes) return fail("zipTooBig", `at most ${PACK_LIMITS.zipBytes} bytes`, 413);
  const r = await importPack(new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return fail(r.code, r.detail, r.code === "notFound" ? 404 : 400);
  await audit(actor, { action: "siteScene.import", targetType: "scene", targetLabel: r.pack, detail: { added: r.added, updated: r.updated } });
  return Response.json({ ok: true, added: r.added, updated: r.updated, pack: r.pack });
}

const Change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enable"), id: z.string().min(1).max(60), enabled: z.boolean() }),
  z.object({ action: z.literal("reorder"), ids: z.array(z.string().min(1).max(60)).max(PACK_LIMITS.scenesInSite) }),
]);

/** Switch a scene on or off, or put the scenes in a new order. */
export async function PATCH(req: Request) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const body = Change.safeParse(await jsonOr(req, null));
  if (!body.success) return fail("bad", "the request is not valid", 400);
  if (body.data.action === "enable") {
    const r = await setEnabled(body.data.id, body.data.enabled);
    if (!r.ok) return fail(r.code, r.detail, 404);
    await audit(actor, { action: "siteScene.enable", targetType: "scene", targetId: body.data.id, targetLabel: body.data.id, detail: { enabled: body.data.enabled } });
  } else {
    const r = await reorder(body.data.ids);
    if (!r.ok) return fail(r.code, r.detail, 409);
    await audit(actor, { action: "siteScene.reorder", targetType: "scene", detail: { ids: body.data.ids } });
  }
  return Response.json({ ok: true });
}
