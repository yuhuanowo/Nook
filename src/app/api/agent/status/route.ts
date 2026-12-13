import { connection } from "next/server";
import { fastModel } from "@/lib/agent/fast";
import { defaultModel, listModels } from "@/lib/agent/models";
import { searchBackend } from "@/lib/agent/search";
import { REQUIRE_LOGIN, agentEnabled, limitsFor, usage } from "@/lib/agent/usage";
import { credsFor, withCreds } from "@/lib/agent/creds";
import { loadSite } from "@/lib/agent/site";
import { getUser } from "@/lib/auth/session";

/** What the companion panel needs before anyone types: can it talk, must you sign in, today's budget, the models. */
export async function GET() {
  // per request: otherwise Next can serve the answer worked out at BUILD time (no key there → "not enabled")
  await connection();
  const enabled = agentEnabled();
  const db = !!process.env.DATABASE_URL;
  const user = db ? await getUser().catch(() => null) : null;
  await loadSite();
  const c = await credsFor(user?.id ?? null);
  return withCreds(c, async () => {
    const own = c.source === "own";
    const [u, l] = user && !own ? await Promise.all([usage(user.id).catch(() => null), limitsFor(user.id).catch(() => null)]) : [null, null];
    return Response.json({
      enabled: enabled || own,
      needsLogin: db && REQUIRE_LOGIN && !user,
      /** "own" = the student's key: no Nook quota applies */
      keySource: c.source,
      limit: user && !own ? (l?.turns ?? null) : null,
      used: u?.turns ?? null,
      models: enabled || own ? await listModels().catch(() => []) : [], // also warms the cache the fast model is picked from
      model: defaultModel(),
      fastModel: fastModel(),
      search: searchBackend(),
    });
  });
}
