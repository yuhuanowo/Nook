import { z } from "zod";

/** What can be looked up: a word or a short phrase, in any script. */
export const Term = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s'’·.()/-]*$/u);

export interface Definition {
  term: string;
  /** IPA for English, 注音 for Chinese; empty when there is none */
  reading: string;
  meanings: { pos?: string; def: string }[];
  /** where it came from, named under the card (the MOE dictionary's licence asks for it, and a model's answer should say it is one) */
  source: "moe" | "freeDictionary" | "model";
}

/** Which dictionary knows this script; null = neither does. Kana means Japanese, whatever Han it comes with. */
export function dictionaryFor(term: string): "english" | "chinese" | null {
  if (/^[A-Za-z][A-Za-z'’ .-]*$/.test(term)) return "english";
  if (/^\p{Script=Han}+$/u.test(term)) return "chinese";
  return null;
}

const FreeDictionary = z
  .array(
    z.object({
      word: z.string(),
      phonetic: z.string().optional(),
      phonetics: z.array(z.object({ text: z.string().optional() })).default([]),
      meanings: z.array(z.object({ partOfSpeech: z.string(), definitions: z.array(z.object({ definition: z.string() })).default([]) })).default([]),
    }),
  )
  .min(1);

const Moedict = z.object({
  title: z.string(),
  heteronyms: z.array(z.object({ bopomofo: z.string().optional(), definitions: z.array(z.object({ type: z.string().optional(), def: z.string() })).default([]) })).min(1),
});

const usable = (d: Definition): Definition | null => {
  const meanings = d.meanings.map((m) => ({ ...m, def: m.def.trim() })).filter((m) => m.def);
  return meanings.length ? { ...d, meanings: meanings.slice(0, 2) } : null;
};

/** The first definition of up to two parts of speech; null when the answer has none, or isn't the shape we know. */
export function fromFreeDictionary(json: unknown): Definition | null {
  const r = FreeDictionary.safeParse(json);
  if (!r.success) return null;
  const [e] = r.data;
  return usable({
    term: e.word,
    reading: e.phonetic || e.phonetics.find((p) => p.text)?.text || "",
    meanings: e.meanings.map((m) => ({ pos: m.partOfSpeech, def: m.definitions[0]?.definition ?? "" })),
    source: "freeDictionary",
  });
}

/** The first two definitions of the first reading. */
export function fromMoedict(json: unknown): Definition | null {
  const r = Moedict.safeParse(json);
  if (!r.success) return null;
  const [h] = r.data.heteronyms;
  return usable({ term: r.data.title, reading: h.bopomofo ?? "", meanings: h.definitions.map((d) => ({ pos: d.type, def: d.def })), source: "moe" });
}

const SOURCES = {
  english: { url: "https://api.dictionaryapi.dev/api/v2/entries/en/", read: fromFreeDictionary },
  chinese: { url: "https://www.moedict.tw/uni/", read: fromMoedict },
};

/** Ask the dictionary for this script. null = it has no such word; throws when it can't be reached. */
export async function lookUp(term: string): Promise<Definition | null> {
  const which = dictionaryFor(term);
  if (!which) return null;
  const { url, read } = SOURCES[which];
  const res = await fetch(url + encodeURIComponent(which === "english" ? term.toLowerCase() : term), { signal: AbortSignal.timeout(6000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`dictionary ${res.status}`);
  return read(await res.json());
}

/** A definition as the back of a flashcard, at most `max` characters, never cut inside an English word. */
export function cardBack(d: Definition, max = 200): string {
  // a Chinese part of speech the way the dictionary prints it (〔動〕), an English one as "adjective."
  const tag = (pos: string) => (/^\p{Script=Han}+$/u.test(pos) ? `〔${pos}〕` : `${pos}. `);
  const text = [d.reading, ...d.meanings.map((m) => (m.pos ? `${tag(m.pos)}${m.def}` : m.def))].filter(Boolean).join(" ");
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1).replace(/[A-Za-z'’-]+$/, "");
  return `${cut.replace(/[\s,;:.，、；：。]+$/, "")}…`;
}
