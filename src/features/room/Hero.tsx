"use client";

import { useEffect, useState } from "react";
import { Pause, PictureInPicture2, Play, RotateCcw, SkipForward } from "lucide-react";
import { IconButton, Tabs, TabsList, TabsTrigger, cn } from "@yuhuanowo/yunui";
import { formatMs, useRemainingMs, useTimer, type Phase } from "@/features/timer/store";
import { PHASE_LABEL, formatClock, greeting, hhmm } from "./copy";
import { timer } from "@/features/rooms/timer";
import { useRoomPrefs } from "./store";
import { usePip } from "./usePip";
import { BIG_BTN, BTN, TEXT_TAB, TEXT_TABS_LIST } from "./ui";

const FONT_CLASS = { figtree: "font-clock-figtree", quicksand: "font-clock-quicksand", sora: "font-clock-sora" } as const;

function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [stepMs]);
  return now;
}

export function useClockFont() {
  return FONT_CLASS[useRoomPrefs((s) => s.clockFont)] ?? FONT_CLASS.figtree;
}

const toggleTimer = () => timer.toggle();

/** Centre of the screen: greeting + clock (home) or the pomodoro (focus). */
export function Hero() {
  const mode = useRoomPrefs((s) => s.mode);
  if (mode === "ambient") return <AmbientCard />;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[47%] -translate-y-1/2 px-4 text-center max-sm:top-[44%]">
      <div key={mode} className="animate-[nook-fade_.15s_linear]">
        {mode === "home" ? <HomeClock /> : <FocusTimer />}
      </div>
    </div>
  );
}

function HomeClock() {
  const now = useNow();
  const { hour12, showGreeting } = useRoomPrefs();
  const font = useClockFont();
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const d = new Date(now);
  const { time, ampm } = formatClock(d, hour12);
  const state = status !== "running" ? "idle" : phase === "focus" ? "focus" : "break";
  return (
    <>
      {showGreeting && <p className="nook-greet mb-2.5">{greeting(d.getHours(), state)}</p>}
      <p className={cn("nook-clock", font)} suppressHydrationWarning>
        {time}
        {ampm && <span className="ml-[.15em] text-[.42em]">{ampm}</span>}
      </p>
      {status === "running" && <RunningHint />}
    </>
  );
}

/** Small line under the home clock while a session runs in the background. */
function RunningHint() {
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  return (
    <p className="nook-sub mt-3">
      {PHASE_LABEL[phase]}還有 <b className="font-semibold text-white tabular-nums">{formatMs(remaining)}</b>
    </p>
  );
}

function FocusTimer() {
  const phase = useTimer((s) => s.phase);
  const status = useTimer((s) => s.status);
  const round = useTimer((s) => s.round);
  const rounds = useTimer((s) => s.roundsBeforeLong);
  const pip = usePip();
  const remaining = useRemainingMs();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const running = status === "running";
  useNow(30_000);

  return (
    <>
      <p className="nook-ask mb-4">{phase === "focus" ? "這次要專注在什麼？" : "休息時間，離開螢幕一下"}</p>
      <Tabs value={phase} onValueChange={(p) => timer.setPhase(p as Phase)} className="pointer-events-auto flex justify-center">
        <TabsList aria-label="階段" className={cn(TEXT_TABS_LIST, "gap-[18px]")}>
          {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => (
            <TabsTrigger key={p} value={p} className={cn(TEXT_TAB, "text-[17px] font-semibold max-sm:text-[15px]")}>
              {PHASE_LABEL[p]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="mt-3 mb-0.5 flex justify-center gap-[7px]" aria-label={`第 ${round + 1} 輪，共 ${rounds} 輪`}>
        {Array.from({ length: rounds }, (_, i) => (
          <i key={i} className={cn("size-[7px] rounded-full", i <= round ? "bg-white" : "bg-white/35")} />
        ))}
      </div>
      <p className={cn("nook-clock", font)}>{formatMs(remaining)}</p>
      <div className="nook-ui pointer-events-auto mt-2.5 flex justify-center gap-3">
        <IconButton
          label={running ? "暫停（空白鍵）" : "開始（空白鍵）"}
          icon={running ? <Pause className="size-[22px]" /> : <Play className="size-[22px]" />}
          onClick={toggleTimer}
          className={BIG_BTN}
        />
        <IconButton label="重設" icon={<RotateCcw className="size-[22px]" />} onClick={timer.reset} className={BIG_BTN} />
        <IconButton label="跳過這段" icon={<SkipForward className="size-[22px]" />} onClick={timer.skip} className={BIG_BTN} />
        {pip.supported && (
          <IconButton
            label={pip.open ? "關閉子母畫面" : "子母畫面（切到別的視窗也看得到）"}
            icon={<PictureInPicture2 className="size-[22px]" />}
            onClick={pip.toggle}
            className={cn(BIG_BTN, pip.open && "bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]")}
          />
        )}
      </div>
      <p className="nook-sub mt-3.5">
        {running ? "" : "現在開始，"}預計 <b className="font-semibold text-white">{hhmm(Date.now() + remaining, hour12)}</b>{" "}
        {phase === "focus" ? "完成" : "回來"}
      </p>
    </>
  );
}

/** Ambient mode: the scene is the point; time shrinks into a corner card. */
function AmbientCard() {
  const now = useNow();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  const showTimer = status !== "idle";
  const { time, ampm } = formatClock(new Date(now), hour12);
  return (
    <div className="nook-ui nook-ambient absolute top-[var(--edge)] right-[var(--edge)] w-[236px] rounded-[18px] p-5 text-center max-sm:right-1/2 max-sm:top-28 max-sm:w-[200px] max-sm:translate-x-1/2">
      <p className="text-[13px] font-semibold text-white/80">{showTimer ? `${PHASE_LABEL[phase]}${status === "paused" ? "（暫停）" : "中"}` : "現在時間"}</p>
      <p className={cn("text-[68px] leading-[1.1] font-normal tracking-[-.02em] tabular-nums max-sm:text-[54px]", font)} suppressHydrationWarning>
        {showTimer ? formatMs(remaining) : time}
        {!showTimer && ampm && <span className="ml-1 text-[.35em]">{ampm}</span>}
      </p>
      <IconButton
        label={status === "running" ? "暫停" : "開始專注"}
        icon={status === "running" ? <Pause className="size-[18px]" /> : <Play className="size-[18px]" />}
        onClick={toggleTimer}
        className={cn(BTN, "mx-auto mt-1.5")}
      />
    </div>
  );
}
