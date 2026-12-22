import { studyUser } from "../_auth";
import { withUserCreds } from "@/lib/agent/with-user";
import { gatewayBase, gatewayHeaders, reportRoleFailure, roleModel } from "@/lib/agent/roles";
import { gatewayFetch } from "@/lib/agent/creds";
import { jsonOr } from "@/lib/http/body";

/**
 * Read a card or an answer aloud with the speech model. Without one: 501 and
 * { fallback: "browser" }, and the page uses the browser's own voice (SpeechSynthesis).
 */
async function handlePOST(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const { text, voice } = (await jsonOr(req, {})) as { text?: string; voice?: string };
  if (!text?.trim()) return Response.json({ error: "empty" }, { status: 400 });
  const model = await roleModel("speech");
  if (!model) return Response.json({ fallback: "browser" }, { status: 501 });
  const r = await gatewayFetch(`${gatewayBase()}/v1/audio/speech`, {
    method: "POST",
    headers: { ...gatewayHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ model, input: text.slice(0, 2000), voice: voice || "alloy", response_format: "mp3" }),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  if (!r?.ok || !r.body) {
    if (r) reportRoleFailure("speech", model, r.status, await r.text().catch(() => ""));
    return Response.json({ fallback: "browser" }, { status: 502 });
  }
  return new Response(r.body, { headers: { "content-type": r.headers.get("content-type") ?? "audio/mpeg", "cache-control": "private, max-age=86400" } });
}

export const POST = withUserCreds(handlePOST);
