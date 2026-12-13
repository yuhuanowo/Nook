import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownRenderer } from "../content/markdown-renderer";

const strong = (md: string) => {
  const { container, unmount } = render(<MarkdownRenderer content={md} />);
  const out = [...container.querySelectorAll("strong, b")].map((e) => e.textContent);
  unmount();
  return out;
};

describe("emphasis next to CJK and full-width punctuation", () => {
  it.each([
    ["**連鎖律（Chain Rule）**是用來計算的法則", "連鎖律（Chain Rule）"],
    ["這叫**「連鎖律」**，很重要", "「連鎖律」"],
    ["**注意：**導數不是斜率", "注意："],
    ["先看**定義。**再看例子", "定義。"],
    ["**（重點）**記住這個", "（重點）"],
    ["英文也行：**Chain Rule**。", "Chain Rule"],
  ])("%s", (md, bold) => {
    expect(strong(md)).toEqual([bold]);
  });

  it("italic too", () => {
    const { container } = render(<MarkdownRenderer content={"這是*「強調」*的寫法"} />);
    expect(container.querySelector("em")?.textContent).toBe("「強調」");
  });
});
