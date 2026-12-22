import { connection } from "next/server";
import { keyState, removeKey, saveKey, setUseOwn } from "@/lib/agent/byok";
import { getUser } from "@/lib/auth/session";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";

async function me() {
  await connection();
  if (!process.env.DATABASE_URL) return null;
  return getUser().catch(() => null);
}
const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401 });

/** Your own key: whether one is saved, masked (••••last4), its gateway, and whether it's in use. The key itself is never returned. */
export async function GET() {
  await connection();
  const user = await me();
  if (!user) return unauthorized();
  return Response.json(await keyState(user.id));
}

/** Save a key ({ base, key }) after testing it against the gateway's /v1/models; { base } alone keeps the saved key. */
export async function PUT(req: Request) {
  const user = await me();
  if (!user) return unauthorized();
  const b = (await jsonOr(req, {})) as { base?: string; key?: string };
  const lang = await requestLang(req);
  if (!b.base?.trim()) return Response.json({ error: apiMessage(lang, "agent.byok.needBase") }, { status: 400 });
  const r = await saveKey(user.id, b.base.trim(), b.key, lang);
  return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: 400 });
}

/** { useOwn } — switch between your key and Nook's (the key stays saved). */
export async function PATCH(req: Request) {
  const user = await me();
  if (!user) return unauthorized();
  const b = (await jsonOr(req, {})) as { useOwn?: boolean };
  return Response.json(await setUseOwn(user.id, !!b.useOwn));
}

export async function DELETE() {
  const user = await me();
  if (!user) return unauthorized();
  return Response.json(await removeKey(user.id));
}
