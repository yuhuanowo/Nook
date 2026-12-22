import { describe, expect, it } from "vitest";
import { looksCut } from "./cut";

describe("a document broken off in the middle", () => {
  it("is seen", () => {
    for (const s of ["# 講義\n\n內容。\n\n**一步一步怎麼做（總流程", "解得 $V_1 = 20", "$$\nI = \\frac{V}{R}", "```js\nconst a = 1;", "# 一\n\n內容。\n\n## 二、節點分析", "（未完", ""])
      expect(looksCut(s), s).toBe(true);
  });
  it("a whole one is not", () => {
    for (const s of ["# 講義\n\n**重點**：$V_1 = 20$ V（見第 8 頁）。", "| a | b |\n|---|---|\n| 1 | 2 |", "$$\nI = 1\n$$", "```sh\necho $HOME (\n```", "- 自我檢查：1) 對；2) 錯", "價錢是 \\$5"])
      expect(looksCut(s), s).toBe(false);
  });
});
