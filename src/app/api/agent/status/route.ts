import { connection } from "next/server";
import { fastModel } from "@/lib/agent/fast";
import { defaultModel, listModels } from "@/lib/agent/models";
import { searchBackend } from "@/lib/agent/search";
import { DAILY_LIMIT, REQUIRE_LOGIN, agentEnabled, usage } from "@/lib/agent/usage";
import { getUser } from "@/lib/auth/session";

/** What the companion panel needs before anyone types: can it talk, must you sign in, today's budget, the models. */
export async function GET() {
  // per request: otherwise Next can serve the answer worked out at BUILD time (no key there → "not enabled")
  await connection();
  const enabled = agentEnabled();
  const db = !!process.env.DATABASE_URL;
  const user = db ? await getUser().catch(() => null) : null;
  const u = user ? await usage(user.id).catch(() => null) : null;
  return Response.json({
    enabled,
    needsLogin: db && REQUIRE_LOGIN && !user,
    limit: user ? DAILY_LIMIT : null,
    used: u?.turns ?? null,
    models: enabled ? await listModels() : [], // also warms the cache the fast model is picked from
    model: defaultModel(),
    fastModel: fastModel(),
    search: searchBackend(),
  });
}
