import { apply, canListen, getRoom, subscribe } from "@/lib/rooms/hub";
import { RoomAction, RoomCode, type RoomEvent } from "@/lib/rooms/protocol";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";
import { jsonOr } from "@/lib/http/body";
import { ipLimit } from "@/lib/http/ip-limit";

// a whole class can sit behind one school address, and all come back at once after a restart
const openStream = ipLimit(240, 60_000);
const joining = ipLimit(240, 60_000);

/** GET → Server-Sent Events: a snapshot on connect, then every change. */
export async function GET(req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  if (!RoomCode.safeParse(code).success) return new Response("bad code", { status: 400 });
  const limited = await openStream(req);
  if (limited) return limited;
  if (!canListen(code)) return Response.json({ error: "rooms-full", message: apiMessage(await requestLang(), "roomsFull") }, { status: 503 });
  // joining a room that doesn't exist yet makes it; a full server says so instead of a broken stream
  if (!getRoom(code)) {
    try {
      subscribe(code, () => {})();
    } catch {
      return Response.json({ error: "rooms-full", message: apiMessage(await requestLang(), "roomsFull") }, { status: 503 });
    }
  }

  const enc = new TextEncoder();
  let off = () => {};
  let ping: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (e: RoomEvent) => controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      controller.enqueue(enc.encode("retry: 3000\n\n"));
      off = subscribe(code, send);
      // proxies (Traefik in Dokploy) drop idle streams; a comment line keeps it open
      ping = setInterval(() => controller.enqueue(enc.encode(": ping\n\n")), 20_000);
      req.signal.addEventListener("abort", () => {
        clearInterval(ping);
        off();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      clearInterval(ping);
      off();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

/** POST → one RoomAction. */
export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  if (!RoomCode.safeParse(code).success) return Response.json({ error: "bad-code" }, { status: 400 });
  const body = RoomAction.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-action" }, { status: 400 });
  if (body.data.type === "join") {
    const limited = await joining(req);
    if (limited) return limited;
  }
  let r: ReturnType<typeof apply>;
  try {
    r = apply(code, body.data);
  } catch {
    return Response.json({ error: "rooms-full", message: apiMessage(await requestLang(), "roomsFull") }, { status: 503 });
  }
  return Response.json(r, { status: r.ok ? 200 : 409 });
}
