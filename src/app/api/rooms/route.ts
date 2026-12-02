import { ensureRoom, getRoom } from "@/lib/rooms/hub";
import { newRoomCode } from "@/lib/rooms/protocol";

/** POST /api/rooms → { code } for a brand-new room. */
export async function POST() {
  for (let i = 0; i < 5; i++) {
    const code = newRoomCode();
    if (!getRoom(code)) {
      ensureRoom(code);
      return Response.json({ code });
    }
  }
  return Response.json({ error: "try-again" }, { status: 503 });
}
