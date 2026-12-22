import { describe, expect, it } from "vitest";
import { traditional } from "./traditional";
import { SIMPLIFIED, TRADITIONAL } from "./traditional-table";

describe("Simplified characters a model slips in", () => {
  it("are put right, one for one", () => {
    expect([...SIMPLIFIED]).toHaveLength([...TRADITIONAL].length);
    // i18n: keep
    expect(traditional("注意出现在两式的正负变号：电压、电流、节点")).toBe("注意出現在兩式的正負變號：電壓、電流、節點"); // i18n: keep
  });
  it("puts right the Japanese forms a model mixes in, and the common words with 后", () => {
    expect(traditional("電源変換後，然后看対應，最后一頁，后面，皇后")).toBe("電源變換後，然後看對應，最後一頁，後面，皇后"); // i18n: keep
  });
  it("leaves Traditional text, formulas, code and Japanese alone", () => {
    for (const s of ["皇后走了十公里，乾淨的台面，裡面只有一臺", "$V_1 = 20\\,\\text{V}$ `const a = 1`", "学校で国語を勉強する"]) expect(traditional(s)).toBe(s); // i18n: keep
  });

  it("么 is 麼, except for the youngest child", () => {
    expect(traditional("內容是什么？怎么做、那么")).toBe("內容是什麼？怎麼做、那麼");
    expect(traditional("老么和么兒")).toBe("老么和么兒");
  });
});
