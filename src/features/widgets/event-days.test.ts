import { describe, expect, it } from "vitest";
import { eventDays } from "./useCalendarEvents";

const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();

describe("the days an event is on", () => {
  it("every day of an all-day event, whose end is the day after its last", () => {
    expect(eventDays({ allDay: true, start: "2026-11-30", end: "2026-12-03" })).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(eventDays({ allDay: true, start: "2026-12-05", end: "2026-12-06" })).toEqual(["2026-12-05"]);
  });
  it("both sides of midnight, but not the day that begins as it ends", () => {
    expect(eventDays({ allDay: false, start: at(5, 22), end: at(6, 2) })).toEqual(["2026-12-05", "2026-12-06"]);
    expect(eventDays({ allDay: false, start: at(5, 22), end: at(6, 0) })).toEqual(["2026-12-05"]);
    expect(eventDays({ allDay: false, start: at(5, 9), end: at(5, 9) })).toEqual(["2026-12-05"]);
  });
});
