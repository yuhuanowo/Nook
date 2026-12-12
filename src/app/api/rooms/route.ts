import { ensureRoom, getRoom } from "@/lib/rooms/hub";
import { newRoomCode } from "@/lib/rooms/protocol";

/** POST /api/rooms → { code } for a brand-new room. */
export async function POST() {
  for (let i = 0; i < 5; i++) {
    const code = newRoomCode();
    if (!getRoom(code)) {
      try {
        ensureRoom(code);
      } catch {
        // the server holds at most MAX_ROOMS rooms at once (they live in memory)
        return Response.json({ error: "rooms-full", message: "現在開著的讀書房太多了，請稍後再試。" }, { status: 503 });
      }
      return Response.json({ code });
    }
  }
  return Response.json({ error: "try-again", message: "沒能開出新房間，請再試一次。" }, { status: 503 });
}
