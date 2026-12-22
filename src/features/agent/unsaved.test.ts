import { describe, expect, it } from "vitest";
import { unsaved, type ChatMsg } from "./chat";

const at = 1_000_000_000;
const msg = (id: string, p: Partial<ChatMsg>): ChatMsg => ({ id, role: "assistant", text: id, createdAt: at, data: { state: "complete" }, ...p });
const q = { id: "q", role: "user" as const, text: "q", createdAt: at - 140_000, data: {} };

describe("a refresh keeps what the server hasn't saved yet", () => {
  it("a reply that took minutes and has just ended", () => {
    const slow = msg("slow", { createdAt: at - 140_000, endedAt: at - 2_000 });
    expect(unsaved([q, slow], [q], false, at).map((m) => m.id)).toEqual(["slow"]);
    // saved by now: the server's copy is the one shown
    expect(unsaved([q, slow], [q, { ...slow, live: undefined } as never], false, at)).toEqual([]);
  });

  it("not one that ended long ago (deleted elsewhere), nor background work that is over", () => {
    expect(unsaved([msg("old", { createdAt: at - 400_000, endedAt: at - 200_000 })], [], false, at)).toEqual([]);
    const bg = msg("bg", { createdAt: at - 400_000, data: { state: "background" } });
    expect(unsaved([bg], [], false, at)).toEqual([]);
    expect(unsaved([bg], [], true, at)).toHaveLength(1);
  });

  it("an error the server never recorded, however long it took", () => {
    expect(unsaved([q, msg("e", { createdAt: at - 140_000, endedAt: at - 90_000, data: { state: "error" } })], [q], false, at)).toHaveLength(1);
  });
});
