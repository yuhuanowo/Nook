"use client";

/*
 * Read text aloud: the gateway's speech model when there is one (/api/study/speech), else the
 * browser's own voice (SpeechSynthesis). Once the server says it has none, the browser is used
 * straight away for the rest of the visit.
 */

let serverless = false;
let playing: HTMLAudioElement | null = null;

/** A voice for the text's language: Chinese text in a zh-TW voice, Latin text in English. */
function browserSpeak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const u = new SpeechSynthesisUtterance(text);
  const zh = /\p{Script=Han}/u.test(text);
  u.lang = zh ? "zh-TW" : /^[\x00-\x7F\s]+$/.test(text) ? "en-US" : navigator.language;
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find((v) => v.lang === u.lang) ?? voices.find((v) => v.lang.startsWith(u.lang.slice(0, 2))) ?? null;
  u.rate = zh ? 1 : 0.92;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  return true;
}

export async function speak(text: string, opts: { signedIn?: boolean } = {}): Promise<"model" | "browser" | "none"> {
  const t = text.trim();
  if (!t) return "none";
  playing?.pause();
  if (!serverless && opts.signedIn !== false) {
    try {
      const r = await fetch("/api/study/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t }) });
      if (r.ok) {
        playing = new Audio(URL.createObjectURL(await r.blob()));
        await playing.play();
        return "model";
      }
      if (r.status === 501) serverless = true;
    } catch {
      /* fall through to the browser */
    }
  }
  return browserSpeak(t) ? "browser" : "none";
}
