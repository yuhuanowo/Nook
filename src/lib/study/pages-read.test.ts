import { describe, expect, it } from "vitest";
import { PagesRead } from "./pages-read";

describe("which pages were read", () => {
  it("the first five pages of 59 are not the file", () => {
    const r = new PagesRead();
    expect(r.missing("a", 59)).toEqual({ from: 1, to: 59 });
    r.add("a", 1, 5);
    expect(r.missing("a", 59)).toEqual({ from: 6, to: 59 });
    r.add("a", 11, 59);
    expect(r.missing("a", 59)).toEqual({ from: 6, to: 10 });
    r.add("a", 6, 10);
    expect(r.missing("a", 59)).toBeNull();
    expect(r.missing("b", 2)).toEqual({ from: 1, to: 2 });
  });

  it("a file without page numbers is read once opened, and an empty answer is not a page", () => {
    const r = new PagesRead();
    r.add("a", 1, 0);
    expect(r.missing("a", 3)).toEqual({ from: 1, to: 3 });
    r.add("b", 1, 1);
    expect(r.missing("b", 0)).toBeNull();
  });
});
