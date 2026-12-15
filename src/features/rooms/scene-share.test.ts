import { describe, expect, it } from "vitest";
import { RoomAction } from "@/lib/rooms/protocol";
import { followRoomScene, sceneForJoin, shareScene } from "./scene-share";

const CUSTOM = "custom:0b9f6c1e-1111-4222-8333-444455556666"; // 43 characters: more than a room accepts

describe("a custom scene and a room", () => {
  it("the id is longer than the protocol allows, so it must never be sent", () => {
    expect(CUSTOM.length).toBe(43);
    expect(RoomAction.safeParse({ type: "join", id: "aaaaaaaaaa", session: "session-0001", name: "甲", sceneId: CUSTOM }).success).toBe(false);
    expect(RoomAction.safeParse({ type: "join", id: "aaaaaaaaaa", session: "session-0001", name: "甲", sceneId: sceneForJoin(CUSTOM) }).success).toBe(true);
    expect(RoomAction.safeParse({ type: "join", id: "aaaaaaaaaa", session: "session-0001", name: "甲", sceneId: sceneForJoin("rainy-window") }).success).toBe(true);
  });
  it("is not shared by the host, and does not get replaced by the room's place", () => {
    expect(shareScene(CUSTOM)).toBe(false);
    expect(shareScene("sakura-river")).toBe(true);
    expect(followRoomScene("sakura-river", CUSTOM)).toBe(false);
    expect(followRoomScene("sakura-river", "rainy-window")).toBe(true);
    expect(followRoomScene("rainy-window", "rainy-window")).toBe(false);
  });
});
