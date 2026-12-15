import { connection } from "next/server";
import { Readable } from "node:stream";
import { getUser } from "@/lib/auth/session";
import { apiMessage } from "@/i18n/errors";
import { requestLang } from "@/i18n/server";
import { begin, spendTicket } from "@/lib/account/export-guard";
import { exportStream } from "@/lib/account/export";

export const maxDuration = 600;

/** The archive: data.json, files, scenes, notes. Streamed as it is made, to the one person the ticket was issued to. */
export async function GET(req: Request, ctx: RouteContext<"/api/account/export/[ticket]">) {
  await connection();
  if (!process.env.DATABASE_URL) return Response.json({ error: "disabled" }, { status: 503 });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const lang = await requestLang(req);
  if (!spendTicket((await ctx.params).ticket, user.id)) return Response.json({ error: apiMessage(lang, "account.exportGone") }, { status: 410 });
  const done = begin(user.id);
  if (!done) return Response.json({ error: apiMessage(lang, "account.exportBusy") }, { status: 409 });
  try {
    const stream = await exportStream(user.id, lang);
    // free the place when the download ends, fails or the browser walks away
    for (const ev of ["end", "close", "error"]) stream.once(ev, done);
    stream.once("error", (e) => console.error("[nook export] failed:", e instanceof Error ? e.message : e));
    const day = new Date().toISOString().slice(0, 10);
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="nook-data-${day}.zip"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    done();
    throw e;
  }
}
