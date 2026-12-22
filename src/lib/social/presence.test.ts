import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { presenceOf, setPresence } from "./presence";

describe("live status for friends and groups", () => {
  it("puts the sender's times on the server's clock, clamps a future start, and fades after three quiet minutes", () => {
    const now = 1_800_000_000_000;
    // their laptop runs two minutes slow
    setPresence("u1", { state: "focus", mode: "pomodoro", sentAt: now - 120_000, since: now - 120_000 - 600_000, endsAt: now - 120_000 + 900_000, subject: { name: "英文" } }, now);
    expect(presenceOf("u1", now)).toMatchObject({ state: "focus", since: now - 600_000, endsAt: now + 900_000, subject: { name: "英文" } });
    setPresence("u2", { state: "focus", mode: "stopwatch", sentAt: now, since: now + 3_600_000, endsAt: null, subject: null }, now);
    expect(presenceOf("u2", now)!.since).toBe(now);
    expect(presenceOf("u1", now + 3 * 60_000)).not.toBeNull();
    expect(presenceOf("u1", now + 3 * 60_000 + 1)).toBeNull();
    expect(presenceOf("nobody", now)).toBeNull();
  });
});
