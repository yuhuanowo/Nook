import { connection } from "next/server";
import { getUser } from "@/lib/auth/session";
import { apiMessage } from "@/i18n/errors";
import { requestLang } from "@/i18n/server";
import { ipLimit } from "@/lib/http/ip-limit";
import { exportRate, isRunning, issueTicket } from "@/lib/account/export-guard";

const byIp = ipLimit(10, 3_600_000);

/** Asks to download the person's data: answers with the address of the archive (one use, two minutes), or why not. */
export async function POST(req: Request) {
  await connection();
  if (!process.env.DATABASE_URL) return Response.json({ error: "disabled" }, { status: 503 });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const lang = await requestLang(req);
  if (isRunning(user.id)) return Response.json({ error: apiMessage(lang, "account.exportBusy") }, { status: 409 });
  const limited = await byIp(req);
  if (limited) return limited;
  if (!exportRate(user.id)) return Response.json({ error: apiMessage(lang, "account.exportLimited") }, { status: 429 });
  return Response.json({ url: `/api/account/export/${issueTicket(user.id)}` });
}
