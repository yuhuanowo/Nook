import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { syncAll } from "@/lib/calendar/run";

/** Run the two-way sync for every calendar this person connected. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "請先登入" }, { status: 401 });
  const body = z.object({ tz: z.string().max(64).optional() }).safeParse(await req.json().catch(() => ({})));
  let tz = body.success && body.data.tz ? body.data.tz : "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  return Response.json(await syncAll(user.id, tz));
}
