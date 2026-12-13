import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { isLang, guessLang, LANG_COOKIE, type Lang } from "./lang";

/** The language of this request: the room's cookie, else the browser's Accept-Language. Call inside a Suspense boundary or a route handler. */
export async function requestLang(req?: Request): Promise<Lang> {
  if (req) {
    const m = /(?:^|;\s*)nook-lang=([^;]+)/.exec(req.headers.get("cookie") ?? "");
    const v = m ? decodeURIComponent(m[1]) : null;
    return isLang(v) ? v : guessLang(req.headers.get("accept-language"));
  }
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "zh-TW";
}

/** The language an account's room is set to (for things the companion starts on its own, with no request). */
export async function userLang(userId: string): Promise<Lang> {
  if (!process.env.DATABASE_URL) return "zh-TW";
  try {
    const { getServerDb } = await import("@/lib/db/server");
    const { userState } = await import("@/lib/db/schema");
    const [row] = await getServerDb()
      .select({ value: userState.value })
      .from(userState)
      .where(and(eq(userState.userId, userId), eq(userState.key, "room")));
    const v = (row?.value as { lang?: unknown } | undefined)?.lang;
    return isLang(v) ? v : "zh-TW";
  } catch {
    return "zh-TW";
  }
}
