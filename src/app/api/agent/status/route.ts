import { connection } from "next/server";
import { getUser } from "@/lib/auth/session";
import { defaultModel, listModels } from "@/lib/agent/models";
import { DAILY_LIMIT, REQUIRE_LOGIN, agentEnabled, usedToday } from "@/lib/agent/usage";

/** What the companion panel shows before anyone types: can it talk, must you sign in, how much is left today, which models it offers. */
export async function GET() {
  // per request: otherwise Next can serve the answer worked out at BUILD time (no key there → "not enabled")
  await connection();
  const enabled = agentEnabled();
  const db = !!process.env.DATABASE_URL;
  const user = db ? await getUser().catch(() => null) : null;
  return Response.json({
    enabled,
    needsLogin: db && REQUIRE_LOGIN && !user,
    limit: user ? DAILY_LIMIT : null,
    used: user ? await usedToday(user.id).catch(() => 0) : null,
    models: enabled ? await listModels() : [],
    model: defaultModel(),
  });
}
