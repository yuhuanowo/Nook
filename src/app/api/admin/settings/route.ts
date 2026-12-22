import { connection } from "next/server";
import { forbidden, requireAdmin } from "@/app/admin/_auth";
import { audit } from "@/lib/admin/audit";
import { getSiteSettings, saveSiteSettings, settingDefaults, SiteSettingsPatch } from "@/lib/admin/site-settings";
import { listProviders, missingProviders } from "@/lib/auth/providers";
import { jsonOr } from "@/lib/http/body";
import { mailProvider } from "@/lib/mail";

async function payload() {
  const base = (process.env.BETTER_AUTH_URL || "").replace(/\/$/, "");
  return {
    settings: await getSiteSettings(),
    defaults: settingDefaults(),
    // how the site sends mail ("resend", "smtp") or null: email sign-up without it lets anyone use any address
    mail: mailProvider(),
    oauth: {
      configured: listProviders(),
      missing: missingProviders(),
      callbackBase: base ? `${base}/api/auth/callback` : null,
    },
  };
}

export async function GET() {
  await connection();
  if (!(await requireAdmin())) return forbidden();
  return Response.json(await payload());
}

export async function PATCH(req: Request) {
  const actor = await requireAdmin();
  if (!actor) return forbidden();
  const body = SiteSettingsPatch.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request", issues: body.error.issues }, { status: 400 });
  const before = await getSiteSettings();
  await saveSiteSettings(body.data, actor.id);
  const changed = Object.fromEntries(Object.entries(body.data).map(([k, v]) => [k, { from: (before as Record<string, unknown>)[k] ?? null, to: v }]));
  await audit(actor, { action: "settings.update", targetType: "settings", detail: changed });
  return Response.json(await payload());
}
