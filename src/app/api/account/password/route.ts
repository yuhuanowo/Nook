import { connection } from "next/server";
import { headers } from "next/headers";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { getAuth } from "@/lib/auth/server";
import { getUser } from "@/lib/auth/session";
import { apiMessage } from "@/i18n/errors";
import { requestLang } from "@/i18n/server";
import { jsonOr } from "@/lib/http/body";
import { rateLimit } from "@/lib/rate-limit";

const Body = z.object({ newPassword: z.string().min(8).max(128) });
const ok = rateLimit(10, 3_600_000);

/**
 * Set a first password on an account that has none (it was made with Google, GitHub…). Only once its email address is
 * verified: that is what lets a password be tied to the address. Changing an existing one is Better Auth's own
 * change-password, which asks for the current password.
 */
export async function POST(req: Request) {
  await connection();
  if (!process.env.DATABASE_URL) return Response.json({ error: "disabled" }, { status: 503 });
  const lang = await requestLang(req);
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!ok(user.id)) return Response.json({ error: apiMessage(lang, "tooMany") }, { status: 429 });
  const body = Body.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  if (!user.emailVerified) return Response.json({ error: apiMessage(lang, "account.notVerified"), code: "NOT_VERIFIED" }, { status: 403 });
  try {
    await getAuth().api.setPassword({ body: { newPassword: body.data.newPassword }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError && e.body?.code === "PASSWORD_ALREADY_SET") return Response.json({ error: apiMessage(lang, "account.alreadySet"), code: "ALREADY_SET" }, { status: 409 });
    if (e instanceof APIError) return Response.json({ error: e.body?.message ?? "bad-request" }, { status: 400 });
    throw e;
  }
  return Response.json({ ok: true });
}
