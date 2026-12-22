"use client";

import { Lock, Pause, PictureInPicture2, Play, RotateCcw, SkipForward, Square } from "lucide-react";
import { Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { formatTimer, useRemainingMs, useTimer, useTimerReading, nextPhase, type Phase } from "@/features/timer/store";
import { formatClock, greeting, hhmm } from "./copy";
import { BigClock, Roll, Secs, dateText, useClockFont } from "./clock/BigClock";
import { FocusTaskPicker } from "./FocusTaskPicker";
import { timer } from "@/features/rooms/timer";
import { useRoomPrefs } from "./store";
import { TALLY_ICONS } from "./tally";
import { usePip } from "./usePip";
import { engageLock } from "@/features/focus/lock";
import { useNow } from "@/lib/useNow";
import { useTodayFocus } from "@/features/stats/today";
import { CountdownLine, PinnedNotes } from "@/features/alarms/HomeTools";
import { useLocale, useTranslations } from "next-intl";

const toggleTimer = () => timer.toggle();

/** Centre of the screen: greeting + clock (home) or the pomodoro (focus). */
export function Hero() {
  const mode = useRoomPrefs((s) => s.mode);
  // 氛圍: the scene is the point — just the time, small, in a corner
  if (mode === "ambient") return <AmbientCorner />;
  // 主畫面: the widgets are the page
  if (mode === "desk") return null;
  if (mode === "home")
    return (
      <div key="home" className="nook-swap nook-home absolute inset-0">
        <BigClock />
        <HomeExtras />
      </div>
    );
  return (
    <div key={mode} className="nook-swap on-scene pointer-events-none absolute inset-0 px-4 text-center">
      <FocusTimer />
    </div>
  );
}

/** Optional greeting, and a quiet line while a session runs in the background. */
function HomeExtras() {
  useLocale(); // greeting and date follow the room's language
  const showGreeting = useRoomPrefs((s) => s.showGreeting);
  const greetingText = useRoomPrefs((s) => s.greetingText.trim());
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const state = status !== "running" ? "idle" : phase === "focus" ? "focus" : "break";
  const now = useNow(60_000);
  return (
    <>
      <div className="on-scene pointer-events-none absolute inset-x-0 bottom-[calc(50%+var(--face-half)+1.25rem)] flex flex-col items-center gap-3 px-4 text-center">
        <PinnedNotes />
        {/* the greeting (if on) goes quiet when idle; the date stays, a little brighter when idle */}
        {showGreeting && <p className="nook-greet text-lg font-medium text-white/85 max-sm:text-base">{greetingText || greeting(new Date(now).getHours(), state)}</p>}
        <p className="nook-dateline text-base font-medium text-white/80" suppressHydrationWarning>
          {dateText(new Date(now))}
        </p>
        {status === "running" && <RunningHint />}
      </div>
      <div className="on-scene pointer-events-none absolute inset-x-0 top-[calc(50%+var(--face-half)+5rem)] flex justify-center">
        <CountdownLine />
      </div>
    </>
  );
}

/** Small line under the home clock while a session runs in the background. */
function RunningHint() {
  const t = useTranslations("room");
  const phase = useTimer((s) => s.phase);
  const { ms, up } = useTimerReading();
  return (
    <p className="text-sm text-white/70">
      {up ? t("hero.focusedSoFar") : t("hero.left", { phase: t(`phase.${phase}`) })}
      <span className="font-medium text-white tabular-nums">{formatTimer(ms, up)}</span>
    </p>
  );
}

const PHASES: Phase[] = ["focus", "short", "long"];

function FocusTimer() {
  const t = useTranslations("room");
  const phase = useTimer((s) => s.phase);
  const status = useTimer((s) => s.status);
  const round = useTimer((s) => s.round);
  const rounds = useTimer((s) => s.roundsBeforeLong);
  const tally = useRoomPrefs((s) => s.tally);
  const tl = useTranslations("lock");
  const pip = usePip();
  const remaining = useRemainingMs();
  const { ms: shown, up } = useTimerReading();
  const mode = useTimer((s) => s.mode);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const running = status === "running";
  const now = useNow(15_000);
  const minutes = useTimer((s) => s.minutes);
  const total = minutes[phase] * 60_000;
  const done = total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 0;
  const next = nextPhase({ phase, round, roundsBeforeLong: rounds });
  const thenText =
    next === "focus" ? t("hero.thenRound", { n: phase === "long" ? 1 : Math.min(round + 1, rounds) }) : t("hero.thenBreak", { phase: t(`phase.${next}`).toLowerCase(), min: minutes[next] });

  // the digits sit exactly where the home clock does (centre of the screen), so
  // switching between 時鐘 and 專注 doesn't make the time jump; everything else
  // hangs above and below them
  return (
    <div className="grid h-full grid-rows-[1fr_auto_1fr]">
      <div className="nook-ui pointer-events-auto flex flex-wrap content-end items-end justify-center gap-3 pb-7 max-sm:pb-5">
        {/* pomodoro counts down in phases; 正計時 counts up until you stop (YPT's stopwatch) */}
        <Toolbar label={t("hero.modeLabel")}>
          {(["pomodoro", "stopwatch"] as const).map((m) => (
            <ToolbarItem
              key={m}
              label={m === "pomodoro" ? t("hero.modePomodoro") : t("hero.modeStopwatch")}
              showLabel
              pressed={mode === m}
              onClick={() => useTimer.getState().configure({ mode: m })}
            />
          ))}
        </Toolbar>
        {!up && (
          <Toolbar label={t("hero.phases")}>
            {PHASES.map((p) => (
              <ToolbarItem key={p} label={t(`phase.${p}`)} showLabel pressed={phase === p} onClick={() => timer.setPhase(p)} />
            ))}
          </Toolbar>
        )}
      </div>
      <TimerDigits text={formatTimer(shown, up)} font={font} trend={up ? 1 : -1} />
      <div className="flex flex-col items-center pt-4">
        {up ? (
          <p className="text-sm text-white/70">{running ? t("hero.stopwatchRunning") : status === "paused" ? t("hero.stopwatchPaused") : t("hero.stopwatchIdle")}</p>
        ) : (
          <>
            {/* how far this session is, and where you are in the set of rounds before the long break */}
            <div className="mb-3 flex w-[min(360px,70vw)] items-center gap-3" aria-hidden>
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                <span className="block h-full rounded-full bg-[var(--accent-solid-strong)] transition-[width] duration-1000 ease-linear" style={{ width: `${done * 100}%` }} />
              </span>
            </div>
            <div
              className="mb-2 flex items-center gap-1.5"
              role="img"
              aria-label={phase === "long" ? t("hero.allRounds", { n: rounds }) : t("hero.roundOf", { n: Math.min(round + 1, rounds), total: rounds })}
            >
              {Array.from({ length: rounds }, (_, i) => {
                // a long break comes after the last round: all of them are done
                const past = phase === "long" || i < round;
                const current = phase === "focus" && i === round;
                const tone = past ? "var(--accent-solid-strong)" : current ? "rgb(255 255 255)" : "rgb(255 255 255 / 0.25)";
                if (tally === "dot") return <span key={i} className="size-1.5 rounded-full transition-colors" style={{ background: tone }} />;
                const Mark = TALLY_ICONS[tally];
                return <Mark key={i} className="size-3 transition-colors" style={{ color: tone }} fill={past ? "currentColor" : "none"} strokeWidth={2.25} aria-hidden />;
              })}
            </div>
            <p className="text-sm text-white/70">
              {phase === "focus" ? t("hero.roundPrefix", { n: Math.min(round + 1, rounds) }) : ""}
              {running ? "" : t("hero.startNow")}
              <span className="font-medium text-white tabular-nums">{hhmm(now + remaining, hour12)}</span>
              {phase === "focus" ? t("hero.ends") : t("hero.backToDesk")}
              <span className="text-white/50 max-lg:hidden">{t("hero.then", { text: thenText })}</span>
            </p>
          </>
        )}
        <TodayLine />
        <div className="nook-ui pointer-events-auto mt-7 flex flex-wrap items-center justify-center gap-3 max-lg:max-w-[26rem] max-sm:mt-5">
          {phase === "focus" && <FocusTaskPicker />}
          <Toolbar label={t("hero.controls")}>
            {/* in a stopwatch "reset" is "stop and keep it"; elsewhere it keeps a focus over a minute too */}
            <ToolbarItem label={up ? t("hero.stopKeep") : t("hero.reset")} icon={up ? <Square /> : <RotateCcw />} onClick={timer.reset} />
            <ToolbarItem
              label={running ? t("hero.pause") : status === "paused" ? t("hero.resume") : t("hero.start")}
              icon={running ? <Pause /> : <Play />}
              showLabel
              emphasis
              onClick={toggleTimer}
              className="min-w-24"
              title={t("hero.space")}
            />
            {!up && <ToolbarItem label={t("hero.skip")} icon={<SkipForward />} onClick={timer.skip} />}
            {phase === "focus" && <ToolbarItem label={tl("lockAction")} title={tl("lockHint")} icon={<Lock />} onClick={() => void engageLock()} />}
            {pip.supported && <ToolbarItem label={pip.open ? t("hero.closePip") : t("hero.pip")} icon={<PictureInPicture2 />} pressed={pip.open} onClick={pip.toggle} className="max-sm:hidden" />}
          </Toolbar>
        </div>
      </div>
    </div>
  );
}

/** Today so far against the daily goal (the minutes of a focus running now included). */
function TodayLine() {
  const t = useTranslations("room");
  const today = useTodayFocus();
  if (!today.ready) return null;
  const done = Math.round(today.minutes);
  return (
    <p className="mt-2 text-xs text-white/60 tabular-nums" aria-label={t("hero.todayAria", { done, goal: today.goal })}>
      {done >= today.goal ? t("hero.todayReached", { done }) : t("hero.today", { done, goal: today.goal })}
    </p>
  );
}

/** 氛圍's only text: the time and the date, quiet, top right. */
function AmbientCorner() {
  const t = useTranslations("room");
  const now = useNow(15_000);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const { ms, up } = useTimerReading();
  const { time, ampm } = formatClock(new Date(now), hour12);
  return (
    <div
      key="ambient"
      data-reserve
      className="nook-swap on-scene pointer-events-none absolute top-[calc(var(--bar-top)+2px)] right-[var(--edge)] text-right max-sm:top-[calc(var(--bar-top)+68px)] max-sm:right-5"
      suppressHydrationWarning
    >
      <p className={cn("text-[44px] leading-none font-semibold tabular-nums max-sm:text-4xl", font)}>
        {time}
        {ampm && <span className="ml-1 text-[.4em]">{ampm}</span>}
      </p>
      <p className="mt-1.5 text-sm font-medium text-white/80">
        {status === "running" ? (up ? t("hero.focusedFull", { time: formatTimer(ms, true) }) : t("hero.leftFull", { phase: t(`phase.${phase}`), time: formatTimer(ms) })) : dateText(new Date(now))}
      </p>
    </div>
  );
}

/** mm:ss in the clock face's type, minutes carrying the accent like the hours do. */
function TimerDigits({ text, font, trend = -1 }: { text: string; font: string; trend?: 1 | -1 }) {
  // mm:ss, or h:mm:ss for a stopwatch past the hour: the leading part carries the accent like the clock's hours
  const parts = text.split(":");
  const [lead, ...rest] = parts;
  const ss = rest.pop()!;
  return (
    <p
      className={cn("nook-face text-[calc(min(21vw,15rem)*var(--face-scale))] max-sm:text-[24vw]", parts.length > 2 && "text-[calc(min(15vw,11rem)*var(--face-scale))] max-sm:text-[17vw]", font)}
      role="timer"
      aria-label={text}
    >
      <span className="nook-hours">
        <Roll v={lead} trend={trend} />
      </span>
      {rest.map((m, i) => (
        <span key={i} className="contents">
          <span className="nook-colon" aria-hidden />
          <Roll v={m} trend={trend} />
        </span>
      ))}
      <span className="nook-colon" aria-hidden />
      <Secs v={ss} trend={trend} />
    </p>
  );
}
