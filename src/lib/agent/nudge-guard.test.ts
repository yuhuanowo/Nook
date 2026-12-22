import { describe, expect, it } from "vitest";
import { alone, nearCopy, repeatsByMeaning } from "./nudge-guard";

// the three lines a student saw one after another (screenshot, 2026-12-18)
const A = "剛剛導數的講解還沒收尾，抱歉那次沒找到教材。要不要直接用 3 題來確認有沒有聽懂？現在都快一點了，隨時可以停。";
const B = "早安。上次導數的講解還沒收尾——今天想接下去的話，我先出 3 題考題，邊寫邊把觀念補齊。";
const C = "早安。上次請我講導數，那次只講到一半就中斷了，今天想把它補完，還是直接出 3 題考題來熱身？";

describe("the companion doesn't bring the same thing up again", () => {
  // cosines measured with gemini-embedding-2: A·B .862, A·C .872, B·C .922; against other topics .595–.722
  it("by meaning: the same unfinished topic in new words is a repeat, other topics aren't", () => {
    expect(repeatsByMeaning([0.862])).toBe(true);
    expect(repeatsByMeaning([0.6, 0.922])).toBe(true);
    expect(repeatsByMeaning([0.677, 0.722, 0.701])).toBe(false);
  });
  it("without embeddings: only a near copy counts (a reworded one can't be told by characters)", () => {
    expect(nearCopy("上次導數的講解還沒收尾，今天想接下去的話，我先出 3 題考題。", [B])).toBe(true);
    expect(nearCopy(C, [A, B])).toBe(false);
    expect(nearCopy("物理的力學作業明天要交，先把第二題的受力圖畫出來？", [A])).toBe(false);
  });
});

describe("alone", () => {
  it("runs one at a time per key, in order, and goes on after a failure", async () => {
    const log: string[] = [];
    const slow =
      (name: string, ms: number, fail = false) =>
      () =>
        new Promise<string>((res, rej) => setTimeout(() => (log.push(name), fail ? rej(new Error(name)) : res(name)), ms));
    const a = alone("k", slow("a", 30));
    const b = alone("k", slow("b", 1, true));
    const c = alone("k", slow("c", 1));
    const other = alone("other", slow("x", 5));
    await Promise.allSettled([a, b, c, other]);
    expect(log).toEqual(["x", "a", "b", "c"]);
    await expect(b).rejects.toThrow("b");
    await expect(c).resolves.toBe("c");
  });
});
