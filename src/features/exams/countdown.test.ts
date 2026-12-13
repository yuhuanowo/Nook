import { beforeAll, describe, expect, it } from "vitest";
import { useRoomPrefs } from "@/features/room/store";
import { formatCountdown, toLocalInput } from "./countdown";

const H = 3_600_000;
// the room language decides the words; these cases are the Chinese ones
beforeAll(() => useRoomPrefs.setState({ lang: "zh-TW" }));
describe("formatCountdown", () => {
  it("English when the room is in English", () => {
    useRoomPrefs.setState({ lang: "en" });
    expect(formatCountdown(3 * 24 * H + 4 * H + 1000, 0)).toBe("3 days 4 h left");
    expect(formatCountdown(12 * 60_000, 0)).toBe("12 min left");
    expect(formatCountdown(0, 5)).toBe("Ended");
    useRoomPrefs.setState({ lang: "zh-TW" });
  });
  it("days and hours", () => expect(formatCountdown(3 * 24 * H + 4 * H + 1000, 0)).toBe("還有 3 天 4 小時"));
  it("whole days", () => expect(formatCountdown(2 * 24 * H, 0)).toBe("還有 2 天"));
  it("hours and minutes", () => expect(formatCountdown(5 * H + 20 * 60_000, 0)).toBe("還有 5 小時 20 分"));
  it("minutes", () => expect(formatCountdown(12 * 60_000, 0)).toBe("還有 12 分"));
  it("past", () => expect(formatCountdown(0, 5)).toBe("已結束"));
  it("local input roundtrip", () => {
    const t = new Date(2026, 11, 2, 9, 5).getTime();
    expect(toLocalInput(t)).toBe("2026-12-02T09:05");
    expect(new Date(toLocalInput(t)).getTime()).toBe(t);
  });
});
