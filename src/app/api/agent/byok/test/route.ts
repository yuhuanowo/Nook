import { connection } from "next/server";
import { testKey } from "@/lib/agent/byok";
import { credsFor } from "@/lib/agent/creds";
import { getUser } from "@/lib/auth/session";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";

/** 測試連線: { base, key? } — call that gateway's /v1/models (key omitted = the saved one). Nothing is saved. */
export async function POST(req: Request) {
  await connection();
  const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const b = (await jsonOr(req, {})) as { base?: string; key?: string };
  let key = b.key?.trim() ?? "";
  if (!key) {
    const c = await credsFor(user.id);
    if (c.source === "own") key = c.key;
  }
  const lang = await requestLang(req);
  if (!b.base?.trim() || !key) return Response.json({ ok: false, error: apiMessage(lang, "agent.byok.needBoth") }, { status: 400 });
  const r = await testKey(b.base.trim(), key, lang);
  return Response.json(r.ok ? { ok: true, count: r.models.length, sample: r.models.slice(0, 6).map((m) => m.label) } : r);
}
