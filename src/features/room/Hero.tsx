"use client";

import { useEffect, useState } from "react";
import { Pause, PictureInPicture2, Play, RotateCcw, SkipForward } from "lucide-react";
import { Button, Card, IconButton, Tabs, TabsList, TabsTrigger, cn } from "@yuhuanowo/yunui";
import { formatMs, useRemainingMs, useTimer, type Phase } from "@/features/timer/store";
import { PHASE_LABEL, formatClock, greeting, hhmm } from "./copy";
import { BigClock, useClockFont } from "./clock/BigClock";
import { timer } from "@/features/rooms/timer";
import { useRoomPrefs } from "./store";
import { usePip } from "./usePip";

function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [stepMs]);
  return now;
}

const toggleTimer = () => timer.toggle();

/** Centre of the screen: greeting + clock (home) or the pomodoro (focus). */
export function Hero() {
  const mode = useRoomPrefs((s) => s.mode);
  if (mode === "ambient") return <AmbientCard />;
  if (mode === "home")
    return (
      <div key="home" className="nook-swap nook-home absolute inset-0">
        <BigClock />
        <HomeExtras />
      </div>
    );
  return (
    <div className="on-scene pointer-events-none absolute inset-x-0 top-[46%] -translate-y-1/2 px-4 text-center max-sm:top-[42%]">
      <div key={mode} className="nook-swap">
        <FocusTimer />
      </div>
    </div>
  );
}

/** Optional greeting, and a quiet line while a session runs in the background. */
function HomeExtras() {
  const showGreeting = useRoomPrefs((s) => s.showGreeting);
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const state = status !== "running" ? "idle" : phase === "focus" ? "focus" : "break";
  return (
    <div className="on-scene pointer-events-none absolute inset-x-0 top-[calc(50%-var(--face-half)-3rem)] text-center">
      {showGreeting && <p className="text-lg font-medium text-white/85 max-sm:text-base">{greeting(new Date().getHours(), state)}</p>}
      {status === "running" && <RunningHint />}
    </div>
  );
}

/** Small line under the home clock while a session runs in the background. */
function RunningHint() {
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  return (
    <p className="mt-2 text-sm text-white/70">
      {PHASE_LABEL[phase]}還有 <span className="font-medium text-white tabular-nums">{formatMs(remaining)}</span>
    </p>
  );
}

const PHASES = (Object.keys(PHASE_LABEL) as Phase[]).map((p) => ({ value: p, label: PHASE_LABEL[p] }));
const SIDE_BTN = "border border-border bg-background/80 p-3 backdrop-blur-xl";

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
      <div className="nook-ui pointer-events-auto flex justify-center">
        <Tabs value={phase} onValueChange={(p) => timer.setPhase(p as Phase)}>
          <TabsList aria-label="階段" className="shadow-md backdrop-blur-xl">
            {PHASES.map((p) => (
              <TabsTrigger key={p.value} value={p.value}>
                {p.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <TimerDigits text={formatMs(remaining)} font={font} />
      <p className="text-sm text-white/65">
        第 {Math.min(round + 1, rounds)} / {rounds} 輪 · {running ? "" : "現在開始，"}
        <span className="font-medium text-white">{hhmm(Date.now() + remaining, hour12)}</span> {phase === "focus" ? "完成" : "回來"}
      </p>
      <div className="nook-ui pointer-events-auto mt-6 flex items-center justify-center gap-2">
        <IconButton label="重設" icon={<RotateCcw className="size-[18px]" />} onClick={timer.reset} className={SIDE_BTN} />
        <Button variant="primary" size="lg" onClick={toggleTimer} className="min-w-[132px] bg-background/80 backdrop-blur-xl" aria-label={running ? "暫停（空白鍵）" : "開始（空白鍵）"}>
          {running ? <Pause className="size-4" /> : <Play className="size-4" />}
          {running ? "暫停" : status === "paused" ? "繼續" : "開始"}
        </Button>
        <IconButton label="跳過這段" icon={<SkipForward className="size-[18px]" />} onClick={timer.skip} className={SIDE_BTN} />
        {pip.supported && (
          <IconButton
            label={pip.open ? "關閉子母畫面" : "子母畫面：切到別的視窗也看得到"}
            icon={<PictureInPicture2 className="size-[18px]" />}
            onClick={pip.toggle}
            className={cn(SIDE_BTN, "max-sm:hidden", pip.open && "bg-muted text-foreground")}
          />
        )}
      </div>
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
    <Card className="nook-ui absolute top-[calc(var(--edge)+48px)] right-[var(--edge)] flex w-[220px] flex-col items-center gap-1 p-4 text-center max-sm:top-24 max-sm:right-1/2 max-sm:translate-x-1/2">
      <p className="text-xs text-muted-foreground">{showTimer ? `${PHASE_LABEL[phase]}${status === "paused" ? " · 暫停" : ""}` : "現在"}</p>
      <p className={cn("text-[56px] leading-none font-semibold tabular-nums", font)} suppressHydrationWarning>
        {showTimer ? formatMs(remaining) : time}
        {!showTimer && ampm && <span className="ml-1 text-[.35em]">{ampm}</span>}
      </p>
      <Button variant="secondary" size="sm" onClick={toggleTimer} className="mt-2">
        {status === "running" ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        {status === "running" ? "暫停" : "開始專注"}
      </Button>
    </Card>
  );
}

/** mm:ss in the clock face's type, minutes carrying the accent like the hours do. */
function TimerDigits({ text, font }: { text: string; font: string }) {
  const [mm, ss] = text.split(":");
  return (
    <p className={cn("nook-face mt-4 text-[min(20vw,11rem)]", font)} role="timer">
      <span className="nook-hours">{mm}</span>
      <span className="nook-colon">:</span>
      {ss}
    </p>
  );
}
