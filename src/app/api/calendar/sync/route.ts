import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { syncAll } from "@/lib/calendar/run";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";

/** Run the two-way sync for every calendar this person connected. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: apiMessage(await requestLang(), "unauthorized") }, { status: 401 });
  const body = z.object({ tz: z.string().max(64).optional() }).safeParse(await jsonOr(req, {}));
  let tz = body.success && body.data.tz ? body.data.tz : "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  return Response.json(await syncAll(user.id, tz));
}
