import { apiMessage } from "@/i18n/errors";
import { requestLang } from "@/i18n/server";

/** An admin action's outcome. A refusal's key (api.admin.*) becomes text in the language of the request. */
export async function actionResponse(req: Request, r: { ok: true } | { ok: false; error: string }) {
  if (r.ok) return Response.json(r);
  return Response.json({ ok: false, error: apiMessage(await requestLang(req), r.error) }, { status: 400 });
}
