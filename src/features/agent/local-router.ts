"use client";

import { applyMix, setSound } from "@/features/mixer/actions";
import { playback } from "@/features/music/nowPlaying";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { timer } from "@/features/rooms/timer";
import { useTimer } from "@/features/timer/store";

/*
 * Obvious commands run right here, with no model call and no quota: "開始專注", "暫停",
 * "換雨聲", "下一首". The thread records them so the companion knows. The same commands
 * back the suggested action on a nudge ("focus:25", "break:5", …).
 */

export interface LocalRoute {
  /** does it, returns what happened (shown in the thread, sent to the session) */
  run: () => Promise<string>;
}

const num = (s: string | undefined, d: number) => {
  const n = Number(s);
  return Number.isFinite(n) && n >= 1 && n <= 180 ? Math.round(n) : d;
};

function focus(minutes?: number) {
  const t = useTimer.getState();
  if (minutes && !t.roomId) t.configure({ minutes: { ...t.minutes, focus: minutes } });
  if (t.phase !== "focus" && !t.roomId) t.setPhase("focus");
  useRoomPrefs.getState().set({ mode: "focus" });
  if (useTimer.getState().status !== "running") timer.start();
  return `開始專注 ${useTimer.getState().minutes.focus} 分`;
}

function breakFor(minutes: number) {
  const t = useTimer.getState();
  if (!t.roomId) {
    t.configure({ minutes: { ...t.minutes, short: minutes } });
    t.setPhase("short");
  }
  if (useTimer.getState().status !== "running") timer.start();
  return `休息 ${minutes} 分`;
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
        return "關掉聲音";
      }
      applyMix({ rain: 0.6 });
      return "換成雨聲";
    case "plan":
    case "review":
    case "open":
      useRoomUi.getState().openPanel("companion");
      return null;
    case "mistakes": {
      // a review quiz from the mistakes that are due (spaced repetition), opened right away
      const [{ quizFromMistakes }, { useStudyDoc }] = await Promise.all([import("@/features/library/items"), import("@/features/library/doc-store")]);
      const r = await quizFromMistakes();
      if (!r) return "錯題本是空的";
      useStudyDoc.getState().open(r.quiz.id);
      return null;
    }
    case "cards":
      // the 單字卡 live on 主畫面
      useRoomPrefs.getState().set({ mode: "desk" });
      return "到主畫面翻單字卡";
  }
  return null;
}

const RULES: [RegExp, (m: RegExpMatchArray) => () => Promise<string> | string][] = [
  [/^(?:開始|來)?(?:專注|讀書|番茄)(?:\s*(\d{1,3})\s*分(?:鐘)?)?$|^開始\s*(\d{1,3})\s*分(?:鐘)?$/, (m) => () => focus(m[1] || m[2] ? num(m[1] ?? m[2], 25) : undefined)],
  [/^(?:暫停|停一下|先停)$/, () => () => (timer.pause(), "暫停計時")],
  [/^(?:繼續|繼續計時)$/, () => () => (timer.start(), "繼續計時")],
  [/^休息(?:\s*(\d{1,2})\s*分(?:鐘)?)?$/, (m) => () => breakFor(num(m[1], 5))],
  [/^(?:換|放|開)?雨聲$|^換成雨聲$/, () => () => (applyMix({ rain: 0.6 }), "換成雨聲")],
  [/^(?:關掉|關)(?:聲音|音景)$|^安靜$/, () => () => (setSound(false), "關掉聲音")],
  [/^(?:下一首|切歌|換一首)$/, () => () => (playback.next(), "下一首")],
  [/^(?:上一首)$/, () => () => (playback.prev(), "上一首")],
];

/** The command this message is, when it is one; null sends it to the companion. */
export function routeLocal(text: string): LocalRoute | null {
  const t = text.trim().replace(/[。！!～~]+$/, "");
  for (const [re, make] of RULES) {
    const m = t.match(re);
    if (m) {
      const go = make(m);
      return { run: async () => await go() };
    }
  }
  return null;
}
