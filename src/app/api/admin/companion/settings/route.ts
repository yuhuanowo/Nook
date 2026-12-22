import { connection } from "next/server";
import { audit } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/auth/admin";
import { creds } from "@/lib/agent/creds";
import { discover, forgetModels, providerOf } from "@/lib/agent/models";
import { loadSite, saveSite, type CompanionSite } from "@/lib/agent/site";
import { jsonOr } from "@/lib/http/body";

/** The companion's site settings, and every chat model Nook's gateway lists (to choose which are open).
 *  ?fresh=1 asks the gateway again now instead of using the list kept for an hour (a model just added there). */
export async function GET(req: Request) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  if (new URL(req.url).searchParams.get("fresh") === "1") forgetModels(creds().id);
  const [site, found] = await Promise.all([loadSite(true), discover()]);
  return Response.json({
    site,
    gateway: (found ?? []).map((m) => ({ id: m.id, label: m.label, provider: providerOf(m.id), images: m.images, thinking: m.thinking })),
  });
}

/** Change some of: models (ids, or null = all), defaultModel, fastModel (null = auto), dailyTurns, dailyUsd. */
export async function PATCH(req: Request) {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const b = (await jsonOr(req, {})) as Partial<CompanionSite>;
  const patch: Partial<CompanionSite> = {};
  if ("models" in b) patch.models = Array.isArray(b.models) ? b.models.filter((x): x is string => typeof x === "string").slice(0, 500) : null;
  if (typeof b.defaultModel === "string" && b.defaultModel.trim()) patch.defaultModel = b.defaultModel.trim();
  if ("fastModel" in b) patch.fastModel = typeof b.fastModel === "string" && b.fastModel.trim() ? b.fastModel.trim() : null;
  if (typeof b.dailyTurns === "number" && b.dailyTurns >= 0) patch.dailyTurns = Math.min(10_000, Math.round(b.dailyTurns));
  if (typeof b.dailyUsd === "number" && b.dailyUsd >= 0) patch.dailyUsd = Math.min(1000, b.dailyUsd);
  // the default model is always open
  if (patch.models && (patch.defaultModel ?? (await loadSite()).defaultModel)) {
    const def = patch.defaultModel ?? (await loadSite()).defaultModel;
    if (!patch.models.includes(def)) patch.models = [def, ...patch.models];
  }
  const site = await saveSite(patch, admin.id);
  await audit(admin, {
    action: "companion.settings",
    targetType: "settings",
    detail: { ...patch, models: patch.models === undefined ? undefined : patch.models === null ? "all" : patch.models.length },
  });
  return Response.json({ site });
}
