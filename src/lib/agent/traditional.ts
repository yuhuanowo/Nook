import { SIMPLIFIED, TRADITIONAL } from "./traditional-table";

/*
 * Models trained mostly on Simplified Chinese slip into it in the middle of a Traditional sentence, whatever they are
 * told. Characters that exist in Simplified only are put right here, one for one, so it works on a stream as it comes.
 * Characters that are also ordinary Traditional ones (里, 后, 干, 台…) are left alone.
 * A few words with such a character are common enough to be put right as words.
 */
const MAP = new Map([...SIMPLIFIED].map((c, i) => [c, TRADITIONAL[i]]));
const ANY = new RegExp(`[${SIMPLIFIED}]`, "g");
// i18n: keep
const WORDS = /([然最之以隨随今])后|后(?=[面來来續续者半])/g;
// 么 is Traditional too, but only in a few words for the youngest (老么, 么兒); anywhere else it is 麼
const ME = /(?<!老)么(?![兒女妹弟])/g; // i18n: keep
// Japanese shares some of them (国, 学, 会): a text with kana in it is left as it is
const KANA = /[\u3041-\u30ff]/;

export const hasKana = (s: string) => KANA.test(s);

export const traditional = (s: string) =>
  hasKana(s)
    ? s
    : s
        .replace(ANY, (c) => MAP.get(c)!)
        .replace(WORDS, "$1後")
        .replace(ME, "麼");
