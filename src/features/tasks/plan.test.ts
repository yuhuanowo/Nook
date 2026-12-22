import { beforeEach, describe, expect, it } from "vitest";
import { setStudyDayStart } from "@/lib/db/types";
import { actualBlocks, minuteToHHMM, planMinute, plannedBlocks, visibleHours } from "./plan";

const at = (h: number, m = 0, d = 16) => new Date(2026, 11, d, h, m).getTime();

describe("the day as a timeline", () => {
  beforeEach(() => setStudyDayStart(4));

  it("a time on a study day is minutes from its turn; before the turn is after midnight", () => {
    expect(planMinute("04:00", 4)).toBe(0);
    expect(planMinute("09:30", 4)).toBe(330);
    expect(planMinute("01:00", 4)).toBe(21 * 60);
    expect(planMinute("25:00", 4)).toBeNull();
    expect(minuteToHHMM(330, 4)).toBe("09:30");
    expect(minuteToHHMM(21 * 60, 4)).toBe("01:00");
  });

  it("planned blocks last their estimate in pomodoros; tasks without a time aren't on it", () => {
    const b = plannedBlocks(
      [
        { id: "b", title: "英文", subjectId: null, estimate: 1, planAt: "14:00", completedAt: null },
        { id: "a", title: "微積分", subjectId: "m", estimate: 3, planAt: "09:00", completedAt: 1 },
        { id: "c", title: "沒排時間", subjectId: null, estimate: 2, planAt: null, completedAt: null },
      ],
      4,
      25,
    );
    expect(b.map((x) => [x.id, x.from, x.to, !!x.done])).toEqual([
      ["a", 300, 375, true],
      ["b", 600, 625, false],
    ]);
  });

  it("what was studied: each focus record on the day, from its start (pauses inside it) to its end", () => {
    const blocks = actualBlocks(
      [
        { id: "s1", phase: "focus", startedAt: at(9), endedAt: at(9, 50), durationMs: 45 * 60_000, subjectId: "m", deletedAt: null, note: "" },
        { id: "s2", phase: "short", startedAt: at(9, 50), endedAt: at(9, 55), durationMs: 5 * 60_000, subjectId: null, deletedAt: null, note: "" },
        { id: "s3", phase: "focus", startedAt: at(10), endedAt: at(10, 25), durationMs: 25 * 60_000, subjectId: null, deletedAt: 1, note: "" },
        { id: "s4", phase: "focus", startedAt: at(9, 0, 15), endedAt: at(9, 25, 15), durationMs: 25 * 60_000, subjectId: null, deletedAt: null, note: "" },
      ],
      "2026-12-16",
    );
    expect(blocks.map((x) => [x.id, x.from, x.to])).toEqual([["s1", 300, 350]]);
  });

  it("shows 08:00 to 22:00 at least, stretched to whatever falls outside", () => {
    expect(visibleHours([], 4)).toEqual({ from: 240, to: 1080 });
    expect(visibleHours([{ id: "x", from: 21 * 60, to: 21 * 60 + 30, title: "", subjectId: null }], 4)).toEqual({ from: 240, to: 22 * 60 });
  });
});
