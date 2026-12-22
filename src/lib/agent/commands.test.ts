import { describe, expect, it } from "vitest";
import { builtIn } from "./commands";

describe("the composer's own commands", () => {
  it("in English and Chinese, with what follows", () => {
    expect(builtIn("/clear")).toEqual({ id: "clear", rest: "" });
    expect(builtIn(" /Compact 留下公式 ")).toEqual({ id: "compact", rest: "留下公式" });
    expect(builtIn("/整理對話")).toEqual({ id: "compact", rest: "" });
    expect(builtIn("/cost")).toEqual({ id: "usage", rest: "" });
  });
  it("nothing else", () => {
    for (const t of ["clear", "/計畫 今天", "/clearly", "/constructor", "把 /clear 是什麼告訴我", "/"]) expect(builtIn(t)).toBeNull();
  });
});
