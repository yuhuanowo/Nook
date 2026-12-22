import { describe, expect, it } from "vitest";
import { announcesNext, emptyClaim } from "./claims";

const none = { tools: 0, job: false, followup: false };

describe("a reply that says it did something is checked against what ran", () => {
  it("catches background work that was never started", () => {
    const seen = "沒問題，我已經啟動任務，幫你把整份 59 頁的講義整理成一份重點清晰的完整筆記。\n\n這個整理需要一點時間，我會把它放在背景處理，好了之後會通知你，你可以先繼續做別的安排。";
    expect(emptyClaim(seen, none)).toBe("job");
    // reading a page first doesn't make it true
    expect(emptyClaim(seen, { ...none, tools: 2 })).toBe("job");
    expect(emptyClaim(seen, { tools: 1, job: true, followup: false })).toBeNull();
    expect(emptyClaim("I've started the job in the background and will let you know when it's done.", none)).toBe("job");
  });

  it("catches a change nothing made", () => {
    expect(emptyClaim("已經幫你把三項任務加進今天的清單。", none)).toBe("act");
    expect(emptyClaim("I've added three tasks for today.", none)).toBe("act");
    expect(emptyClaim("已經幫你把三項任務加進今天的清單。", { ...none, tools: 1 })).toBeNull();
  });

  it("leaves offers, explanations, honest answers and earlier turns alone", () => {
    for (const s of [
      "要我放到背景做，好了再通知你嗎？",
      "這一章的背景知識是克希荷夫定律。",
      "網目分析先假設每個網目的電流，再列 KVL。",
      "我還沒有啟動背景工作。",
      "剛才已經幫你把任務加進今天了。",
      "先讀第五章，再做習題 1–15。",
    ])
      expect(emptyClaim(s, none), s).toBeNull();
    expect(emptyClaim("好，做好了我會提醒你。", { tools: 1, job: false, followup: true })).toBeNull();
  });
});

describe("stopping halfway", () => {
  it("sees a next step that was announced and not done", () => {
    for (const s of [
      "03 完成。修掉 fig62 圖說錯字，然後寫 `src/04.html`。",
      "02 完成。續寫 `src/03.html`。",
      "已讀 p013、p014。繼續讀 p015、p016。",
      "最後一頁自測區好像沒出現，查一下 PDF 文字。",
      "The layout is good. Check the few pages where I placed the circuit diagram and confirm that the cropping is correct.",
      "Continuing with the actual writing work: from here on I'll create `src/02.html`",
    ])
      expect(announcesNext(s), s).toBe(true);
  });
  it("lets a real ending end", () => {
    for (const s of [
      "講義做好了，放在「講義/Ch6.pdf」。",
      "接下來你可以先讀第五章，再做習題。",
      "講義做好了。\n\n要不要接著出幾題考你？",
      "好了，現在開始專注吧，我陪你讀。",
      "先畫參考節點，再對每個節點列 KCL。",
      "V₁ = 20 V，V₂ = 40 V。",
      "講義做好了，每個數字都驗算過。",
      "結果我核對過，跟投影片一致。",
      "If you want, I can write a quiz next.",
      "",
    ])
      expect(announcesNext(s), s).toBe(false);
  });
});
