import { ensureRoom, getRoom } from "@/lib/rooms/hub";
import { newRoomCode } from "@/lib/rooms/protocol";
import { requestLang } from "@/i18n/server";
import { apiMessage } from "@/i18n/errors";

/** POST /api/rooms → { code } for a brand-new room. */
export async function POST() {
  for (let i = 0; i < 5; i++) {
    const code = newRoomCode();
    if (!getRoom(code)) {
      try {
        ensureRoom(code);
      } catch {
        // the server holds at most MAX_ROOMS rooms at once (they live in memory)
        return Response.json({ error: "rooms-full", message: apiMessage(await requestLang(), "roomsFull") }, { status: 503 });
      }
      return Response.json({ code });
    }
  }
  return Response.json({ error: "try-again", message: apiMessage(await requestLang(), "roomTryAgain") }, { status: 503 });
}
