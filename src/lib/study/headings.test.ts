import { describe, expect, it } from "vitest";
import { numberSection } from "./headings";

describe("sections written one by one, numbered as one text", () => {
  it("whatever each was numbered with", () => {
    expect(numberSection("# 第 1 節 本章定位\n\n## 1.1 解什麼？\n文字\n## 1.2 為什麼", 1)).toBe("## 1. 本章定位\n\n### 1.1 解什麼？\n文字\n### 1.2 為什麼");
    expect(numberSection("## 四、三相電路\n### 4.1 題目\n#### 細節\n### 4.2 求解", 5)).toBe("## 5. 三相電路\n### 5.1 題目\n#### 細節\n### 5.2 求解");
    expect(numberSection("## 三、電源處理\n### Case 0：基本", 3)).toBe("## 3. 電源處理\n### 3.1 Case 0：基本");
  });
  it("leaves code, numbers that are the title, and untitled sections alone", () => {
    expect(numberSection("## 程式\n```sh\n# 1. 註解\n```", 2)).toBe("## 2. 程式\n```sh\n# 1. 註解\n```");
    expect(numberSection("## 2024 年考題", 4)).toBe("## 4. 2024 年考題");
    expect(numberSection("## 三相電路", 4)).toBe("## 4. 三相電路");
    expect(numberSection("先說一句。\n## 二、標題", 2)).toBe("先說一句。\n## 二、標題");
  });
});
