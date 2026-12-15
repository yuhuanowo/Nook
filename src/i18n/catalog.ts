import { SERVER_MESSAGES } from "@/i18n/catalog-server";
import type { Lang } from "./lang";
import type { Messages } from "./messages";

/**
 * The catalogues the client code reads (Providers, tr()). On the server and in tests both are there from the start;
 * in the browser a catalogue is its own chunk, fetched for the language the room is in (and for the other one only
 * when the language is switched), instead of both riding along in the first load.
 */
const loaded: Partial<Record<Lang, Messages>> = { ...SERVER_MESSAGES };
const pending: Partial<Record<Lang, Promise<Messages>>> = {};

/** The catalogue for `lang`; before it has loaded, whichever one is (never undefined, so a stray call can't throw). */
export const getMessages = (lang: Lang): Messages => loaded[lang] ?? loaded["zh-TW"] ?? loaded.en ?? ({} as Messages);

/** A promise React's use() can read without suspending once it has settled (it honours `status` / `value`). */
type Tracked = Promise<Messages> & { status?: "fulfilled"; value?: Messages };

/**
 * One promise per language, kept: use() must get the same object on every render (a fresh one would suspend each
 * time), and one already loaded is marked fulfilled so the render that reads it never suspends.
 */
export function loadMessages(lang: Lang): Promise<Messages> {
  const have = loaded[lang];
  if (have && !pending[lang]) pending[lang] = Object.assign(Promise.resolve(have), { status: "fulfilled" as const, value: have });
  return (pending[lang] ??= (lang === "en" ? import("../../messages/en.json") : import("../../messages/zh-TW.json")).then((m) => {
    const msgs = m.default as unknown as Messages;
    loaded[lang] = msgs;
    Object.assign(pending[lang]!, { status: "fulfilled", value: msgs } satisfies Partial<Tracked>);
    return msgs;
  }));
}
