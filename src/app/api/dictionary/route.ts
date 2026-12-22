import { agentEnabled, canTakeTurn } from "@/lib/agent/usage";
import { withUserCreds } from "@/lib/agent/with-user";
import { getUser } from "@/lib/auth/session";
import { defineWithModel } from "@/lib/dictionary/model";
import { lookUp, Term, type Definition } from "@/lib/dictionary/lookup";
import { ipLimit } from "@/lib/http/ip-limit";
import { rateLimit } from "@/lib/rate-limit";
import type { Lang } from "@/i18n/lang";
import { requestLang } from "@/i18n/server";

const limit = ipLimit(120, 60_000);
const modelLookups = rateLimit(60, 60 * 60_000);

/**
 * A word's reading and first meanings, for the flashcard widget: English from the Free Dictionary API, Chinese from
 * the Ministry of Education's dictionary (教育部《重編國語辭典修訂本》, served by moedict.tw), and what neither has
 * from the companion's fast model when someone is signed in. Asked from the server, so a dictionary sees the word
 * but never who looked it up.
 * 400 not a word · 404 nobody knows it · 502 the dictionary can't be reached.
 */
export const GET = withUserCreds(async (request: Request) => {
  const limited = await limit(request);
  if (limited) return limited;
  const term = Term.safeParse(new URL(request.url).searchParams.get("word") ?? "");
  if (!term.success) return Response.json({ error: "invalid_word" }, { status: 400 });
  let unreachable = false;
  const listed = await lookUp(term.data).catch(() => {
    unreachable = true;
    return null;
  });
  if (listed) return Response.json(listed, { headers: { "Cache-Control": "public, max-age=86400" } });
  const defined = await askModel(term.data, await requestLang(request)).catch(() => null);
  if (defined) return Response.json(defined, { headers: { "Cache-Control": "private, max-age=86400" } });
  return unreachable ? Response.json({ error: "unavailable" }, { status: 502 }) : Response.json({ error: "not_found" }, { status: 404 });
});

async function askModel(term: string, lang: Lang): Promise<Definition | null> {
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (!user || !agentEnabled() || !modelLookups(user.id) || !(await canTakeTurn(user.id)).ok) return null;
  return defineWithModel(term, lang);
}
