import { describe, expect, it } from "vitest";
import { citeTokens } from "./citations";

const sources = [
  { id: "s1", domain: "zh.wikipedia.org" },
  { id: "s2", domain: "ntu.edu.tw" },
];

describe("citeTokens", () => {
  it("is one plain token without sources or markers", () => {
    expect(citeTokens("你好", [])).toEqual([{ id: "answer", text: "你好" }]);
    expect(citeTokens("你好 [x.com]", sources)).toEqual([{ id: "answer", text: "你好 [x.com]" }]);
    expect(citeTokens("", sources)).toEqual([]);
  });
  it("maps a [domain] marker to the turn's source, subdomains included", () => {
    const t = citeTokens("連鎖律很重要 [wikipedia.org]。再看 [ntu.edu.tw] 的講義", sources);
    expect(t.map((x) => x.text).join("")).toBe("連鎖律很重要wikipedia.org。再看ntu.edu.tw 的講義");
    expect(t.filter((x) => x.cite).map((x) => x.sourceId)).toEqual(["s1", "s2"]);
  });
  it("leaves markdown links and unknown domains alone", () => {
    expect(citeTokens("[wikipedia.org](https://wikipedia.org) [other.com]", sources)).toHaveLength(1);
  });
});
