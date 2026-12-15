import { describe, expect, it } from "vitest";
import { cardBack, dictionaryFor, fromFreeDictionary, fromMoedict, Term } from "./lookup";

describe("dictionary lookup", () => {
  it("accepts words in any script, refuses what isn't one", () => {
    for (const w of ["ephemeral", "well-being", "o'clock", "導數", "勉強する", "été", "H2O"]) expect(Term.safeParse(w).success, w).toBe(true);
    for (const w of ["", "../etc", "<b>", "x".repeat(49), "{json}"]) expect(Term.safeParse(w).success, w).toBe(false);
  });

  it("picks the dictionary by script", () => {
    expect(dictionaryFor("ad hoc")).toBe("english");
    expect(dictionaryFor("極限")).toBe("chinese");
    expect(dictionaryFor("勉強する")).toBeNull();
    expect(dictionaryFor("été")).toBeNull();
  });

  it("reads an English entry: the first written phonetic, no empty parts of speech", () => {
    const entry = {
      word: "ephemeral",
      phonetics: [{ audio: "x.mp3" }, { text: "/ɪˈfɛmərəl/" }],
      meanings: [
        { partOfSpeech: "noun", definitions: [] },
        { partOfSpeech: "adjective", definitions: [{ definition: "Lasting for a short period of time." }] },
      ],
    };
    expect(fromFreeDictionary([entry])).toEqual({
      term: "ephemeral",
      reading: "/ɪˈfɛmərəl/",
      meanings: [{ pos: "adjective", def: "Lasting for a short period of time." }],
      source: "freeDictionary",
    });
    expect(fromFreeDictionary([{ ...entry, meanings: [] }])).toBeNull();
    expect(fromFreeDictionary({ title: "No Definitions Found" })).toBeNull();
  });

  it("reads a Chinese entry with its 注音", () => {
    const d = fromMoedict({ title: "短暫", heteronyms: [{ bopomofo: "ㄉㄨㄢˇ ㄓㄢˋ", definitions: [{ def: "時間短促、持續的時間不長。" }] }] });
    expect(cardBack(d!)).toBe("ㄉㄨㄢˇ ㄓㄢˋ 時間短促、持續的時間不長。");
    expect(fromMoedict({ error: "Not Found", terms: [] })).toBeNull();
  });

  it("prints a Chinese part of speech as the dictionary does", () => {
    expect(cardBack({ term: "讀書", reading: "ㄉㄨˊ ㄕㄨ", meanings: [{ pos: "動", def: "閱讀書籍。" }], source: "moe" })).toBe("ㄉㄨˊ ㄕㄨ 〔動〕閱讀書籍。");
    expect(cardBack({ term: "w", reading: "", meanings: [{ pos: "noun", def: "A word." }], source: "freeDictionary" })).toBe("noun. A word.");
  });

  it("cuts a long back outside an English word", () => {
    const back = cardBack({ term: "w", reading: "", meanings: [{ def: "word ".repeat(80) }], source: "freeDictionary" }, 60);
    expect(back.length).toBeLessThanOrEqual(60);
    expect(back).toMatch(/word…$/);
  });
});
