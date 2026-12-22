"use client";

import { applyMix, setSound } from "@/features/mixer/actions";
import { playback } from "@/features/music/nowPlaying";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { timer } from "@/features/rooms/timer";
import { useTimer } from "@/features/timer/store";
import { tr } from "@/i18n/translator";
import type { StepT } from "./steps";

/** The words a command answers with, in the room's language at the moment it runs. */
const lt: StepT = (key, values) => (tr("companion") as unknown as StepT)(key, values);

/*
 * Obvious commands run right here, with no model call and no quota: "開始專注", "暫停",
 * "換雨聲", "下一首". The thread records them so the companion knows. The same commands
 * back the suggested action on a nudge ("focus:25", "break:5", …).
 */

interface LocalRoute {
  /** does it, returns what happened (shown in the thread, sent to the session) */
  run: () => Promise<string>;
}

const num = (s: string | undefined, d: number) => {
  const n = Number(s);
  return Number.isFinite(n) && n >= 1 && n <= 180 ? Math.round(n) : d;
};

function focus(minutes?: number) {
  const t = useTimer.getState();
  if (minutes) t.configure({ minutes: { ...t.minutes, focus: minutes } });
  if (t.phase !== "focus") t.setPhase("focus");
  useRoomPrefs.getState().set({ mode: "focus" });
  if (useTimer.getState().status !== "running") timer.start();
  return lt("local.focus", { minutes: useTimer.getState().minutes.focus });
}

function breakFor(minutes: number) {
  const t = useTimer.getState();
  t.configure({ minutes: { ...t.minutes, short: minutes } });
  t.setPhase("short");
  if (useTimer.getState().status !== "running") timer.start();
  return lt("local.break", { minutes });
}

/** A command string from a nudge's suggested action. */
export async function runCommand(command: string): Promise<string | null> {
  const [verb, arg] = command.split(":");
  switch (verb) {
    case "focus":
      return focus(num(arg, 25));
    case "break":
      return breakFor(num(arg, 5));
    case "sounds":
      if (arg === "off") {
        setSound(false);
        return lt("local.soundOff");
      }
      applyMix({ rain: 0.6 });
      return lt("local.rain");
    case "plan":
    case "review":
    case "open":
      useRoomUi.getState().openPanel("companion");
      return null;
    case "mistakes": {
      // a review quiz from the mistakes that are due (spaced repetition), opened right away
      const [{ quizFromMistakes }, { useStudyDoc }] = await Promise.all([import("@/features/library/items"), import("@/features/library/doc-store")]);
      const r = await quizFromMistakes();
      if (!r) return lt("local.mistakesEmpty");
      useStudyDoc.getState().open(r.quiz.id);
      return null;
    }
    case "cards":
      // the flashcards live on Home
      useRoomPrefs.getState().set({ mode: "desk" });
      return lt("local.cards");
  }
  return null;
}

// The typed Chinese commands are matched as data (what the student types), so each line keeps its Chinese on purpose.
// English commands sit beside each one.
// `when`: a word that is also an everyday answer ("繼續" to the companion's "要繼續嗎？") is a command only while it can be one.
const paused = () => useTimer.getState().status === "paused";
const RULES: [RegExp, (m: RegExpMatchArray) => () => Promise<string> | string, (() => boolean)?][] = [
  // i18n: keep
  [/^(?:開始|來)?(?:專注|讀書|番茄)(?:\s*(\d{1,3})\s*分(?:鐘)?)?$|^開始\s*(\d{1,3})\s*分(?:鐘)?$/, (m) => () => focus(m[1] || m[2] ? num(m[1] ?? m[2], 25) : undefined)],
  [/^(?:start|begin)\s+(?:focus|studying|a pomodoro)(?:\s+(\d{1,3})\s*(?:min|minutes?))?$/i, (m) => () => focus(m[1] ? num(m[1], 25) : undefined)],
  // i18n: keep
  [/^(?:暫停|停一下|先停)$/, () => () => (timer.pause(), lt("local.pause"))],
  [/^(?:pause|hold on)$/i, () => () => (timer.pause(), lt("local.pause"))],
  // i18n: keep
  [/^繼續計時$/, () => () => (timer.start(), lt("local.resume"))],
  // i18n: keep
  [/^繼續$/, () => () => (timer.start(), lt("local.resume")), paused],
  [/^(?:continue|resume)$/i, () => () => (timer.start(), lt("local.resume")), paused],
  // i18n: keep
  [/^休息(?:\s*(\d{1,2})\s*分(?:鐘)?)?$/, (m) => () => breakFor(num(m[1], 5))],
  [/^break(?:\s+(\d{1,2})\s*(?:min|minutes?))?$/i, (m) => () => breakFor(num(m[1], 5))],
  // i18n: keep
  [/^(?:換|放|開)?雨聲$|^換成雨聲$/, () => () => (applyMix({ rain: 0.6 }), lt("local.rain"))],
  [/^(?:play\s+)?rain(?:\s+sounds?)?$|^switch to rain$/i, () => () => (applyMix({ rain: 0.6 }), lt("local.rain"))],
  // i18n: keep
  [/^(?:關掉|關)(?:聲音|音景)$|^安靜$/, () => () => (setSound(false), lt("local.soundOff"))],
  [/^(?:turn\s+)?(?:sound|sounds)\s+off$|^quiet$/i, () => () => (setSound(false), lt("local.soundOff"))],
  // i18n: keep
  [/^(?:下一首|切歌|換一首)$/, () => () => (playback.next(), lt("local.next"))],
  [/^next(?:\s+(?:track|song))?$/i, () => () => (playback.next(), lt("local.next"))],
  // i18n: keep
  [/^(?:上一首)$/, () => () => (playback.prev(), lt("local.prev"))],
  [/^(?:previous|prev)(?:\s+(?:track|song))?$/i, () => () => (playback.prev(), lt("local.prev"))],
];

/** The command this message is, when it is one; null sends it to the companion. */
export function routeLocal(text: string): LocalRoute | null {
  const t = text.trim().replace(/[。！!～~]+$/, "");
  for (const [re, make, when] of RULES) {
    const m = t.match(re);
    if (m && (!when || when())) {
      const go = make(m);
      return { run: async () => await go() };
    }
  }
  return null;
}
