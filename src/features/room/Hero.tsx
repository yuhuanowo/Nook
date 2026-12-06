"use client";


import {
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import { Card, Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import {
  formatMs,
  useRemainingMs,
  useTimer,
  type Phase,
} from "@/features/timer/store";
import { PHASE_LABEL, formatClock, greeting, hhmm } from "./copy";
import { BigClock, Roll, Secs, dateText, useClockFont } from "./clock/BigClock";
import { FocusTaskPicker } from "./FocusTaskPicker";
import { timer } from "@/features/rooms/timer";
import { useRoomPrefs } from "./store";
import { usePip } from "./usePip";
import { useNow } from "@/lib/useNow";
import { CountdownLine, PinnedNotes } from "@/features/alarms/HomeTools";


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
    <div
      key={mode}
      className="nook-swap on-scene pointer-events-none absolute inset-0 px-4 text-center"
    >
      <FocusTimer />
    </div>
  );
}

/** Optional greeting, and a quiet line while a session runs in the background. */
function HomeExtras() {
  const showGreeting = useRoomPrefs((s) => s.showGreeting);
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const state = status !== "running" ? "idle" : phase === "focus" ? "focus" : "break";
  const now = useNow(60_000);
  return (
    <>
      <div className="on-scene pointer-events-none absolute inset-x-0 bottom-[calc(50%+var(--face-half)+1.25rem)] flex flex-col items-center gap-3 px-4 text-center">
        <PinnedNotes />
        {/* one place above the clock: the greeting while you're here, the date when the room goes idle */}
        <div className="grid justify-items-center">
          {showGreeting && <p className="nook-greet text-lg font-medium text-white/85 [grid-area:1/1] max-sm:text-base">{greeting(new Date(now).getHours(), state)}</p>}
          <p className="nook-dateline text-base font-medium text-white/80 [grid-area:1/1]" suppressHydrationWarning>
            {dateText(new Date(now))}
          </p>
        </div>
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
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  return (
    <p className="text-sm text-white/70">
      {PHASE_LABEL[phase]}還有{" "}
      <span className="font-medium text-white tabular-nums">
        {formatMs(remaining)}
      </span>
    </p>
  );
}

const PHASES = (Object.keys(PHASE_LABEL) as Phase[]).map((p) => ({
  value: p,
  label: PHASE_LABEL[p],
}));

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
  const now = useNow(15_000);

  // the digits sit exactly where the home clock does (centre of the screen), so
  // switching between 時鐘 and 專注 doesn't make the time jump; everything else
  // hangs above and below them
  return (
    <div className="grid h-full grid-rows-[1fr_auto_1fr]">
      <div className="nook-ui pointer-events-auto flex items-end justify-center pb-7 max-sm:pb-5">
        <Toolbar label="階段">
          {PHASES.map((p) => (
            <ToolbarItem
              key={p.value}
              label={p.label}
              showLabel
              pressed={phase === p.value}
              onClick={() => timer.setPhase(p.value)}
            />
          ))}
        </Toolbar>
      </div>
      <TimerDigits text={formatMs(remaining)} font={font} />
      <div className="flex flex-col items-center pt-4">
        <p className="text-sm text-white/70">
          {phase === "focus" ? `第 ${Math.min(round + 1, rounds)} 輪，` : ""}
          {running ? "" : "現在開始，"}
          <span className="font-medium text-white tabular-nums">
            {hhmm(now + remaining, hour12)}
          </span>
          {phase === "focus" ? " 結束" : " 回到書桌"}
        </p>
        <div className="nook-ui pointer-events-auto mt-7 flex flex-wrap items-center justify-center gap-3 max-sm:mt-5">
          {phase === "focus" && <FocusTaskPicker />}
          <Toolbar label="計時">
            <ToolbarItem
              label="重設"
              icon={<RotateCcw />}
              onClick={timer.reset}
            />
            <ToolbarItem
              label={running ? "暫停" : status === "paused" ? "繼續" : "開始"}
              icon={running ? <Pause /> : <Play />}
              showLabel
              emphasis
              onClick={toggleTimer}
              className="min-w-24"
              title="空白鍵"
            />
            <ToolbarItem
              label="跳過這段"
              icon={<SkipForward />}
              onClick={timer.skip}
            />
            {pip.supported && (
              <ToolbarItem
                label={pip.open ? "關閉子母畫面" : "子母畫面"}
                icon={<PictureInPicture2 />}
                pressed={pip.open}
                onClick={pip.toggle}
                className="max-sm:hidden"
              />
            )}
          </Toolbar>
        </div>
      </div>
    </div>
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
    <Card className="nook-ui pointer-events-auto absolute top-[calc(var(--edge)+48px)] right-[var(--edge)] flex w-[220px] flex-col items-center gap-1 rounded-3xl border-border bg-background/80 p-5 text-center shadow-md backdrop-blur-xl max-sm:top-20 max-sm:right-1/2 max-sm:translate-x-1/2">
      <p className="text-xs text-muted-foreground">
        {showTimer
          ? status === "paused"
            ? `${PHASE_LABEL[phase]}暫停中`
            : `${PHASE_LABEL[phase]}中`
          : "現在"}
      </p>
      <p
        className={cn(
          "text-[56px] leading-none font-semibold tabular-nums",
          font,
        )}
        suppressHydrationWarning
      >
        {showTimer ? formatMs(remaining) : time}
        {!showTimer && ampm && (
          <span className="ml-1 text-[.35em]">{ampm}</span>
        )}
      </p>
      <ToolbarItem
        label={status === "running" ? "暫停" : "開始專注"}
        icon={status === "running" ? <Pause /> : <Play />}
        showLabel
        emphasis
        onClick={toggleTimer}
        className="mt-3"
      />
    </Card>
  );
}

/** mm:ss in the clock face's type, minutes carrying the accent like the hours do. */
function TimerDigits({ text, font }: { text: string; font: string }) {
  const [mm, ss] = text.split(":");
  return (
    <p
      className={cn(
        "nook-face text-[calc(min(21vw,15rem)*var(--face-scale))] max-sm:text-[24vw]",
        font,
      )}
      role="timer"
      aria-label={text}
    >
      <span className="nook-hours">
        <Roll v={mm} trend={-1} />
      </span>
      <span className="nook-colon" aria-hidden />
      <Secs v={ss} trend={-1} />
    </p>
  );
}
