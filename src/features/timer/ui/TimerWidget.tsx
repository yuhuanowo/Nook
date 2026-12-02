"use client";

import { Minus, Pause, Play, Plus, RotateCcw, Settings2, SkipForward, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatMs, useRemainingMs, useTimer, type Phase } from "../store";
import { PHASE_COLOR, PHASE_LABEL, startTimer } from "./actions";

const R = 88;
const C = 2 * Math.PI * R;

export function TimerWidget() {
  const phase = useTimer((s) => s.phase);
  const status = useTimer((s) => s.status);
  const minutes = useTimer((s) => s.minutes);
  const round = useTimer((s) => s.round);
  const rounds = useTimer((s) => s.roundsBeforeLong);
  const roomId = useTimer((s) => s.roomId);
  const taskId = useTimer((s) => s.taskId);
  const remaining = useRemainingMs();
  const t = useTimer.getState();

  const total = minutes[phase] * 60_000;
  const progress = total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 0;
  const color = PHASE_COLOR[phase];
  const locked = !!roomId;
  const running = status === "running";

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full gap-1 rounded-full bg-black/25 p-1" role="tablist" aria-label="階段">
        {(["focus", "short", "long"] as Phase[]).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={phase === p}
            disabled={locked}
            onClick={() => t.setPhase(p)}
            className={cn(
              "h-10 flex-1 rounded-full text-sm transition-colors focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none disabled:opacity-50",
              phase === p ? "font-medium text-black" : "text-white/70 hover:bg-white/10",
            )}
            style={phase === p ? { background: PHASE_COLOR[p] } : undefined}
          >
            {PHASE_LABEL[p]}
          </button>
        ))}
      </div>

      <div className="relative size-48">
        <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
          <circle cx="100" cy="100" r={R} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="8" />
          <circle
            cx="100"
            cy="100"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
            style={{ transition: "stroke-dashoffset 400ms linear, stroke 300ms" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            role="timer"
            aria-label={`剩餘 ${formatMs(remaining)}`}
            className="font-display text-5xl font-medium tabular-nums"
          >
            {formatMs(remaining)}
          </span>
          <span className="mt-1 text-xs text-white/55">
            {locked ? "跟著房間" : running ? `${PHASE_LABEL[phase]}中` : status === "paused" ? "已暫停" : "準備好了"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5" aria-label={`第 ${round + 1} 輪，共 ${rounds} 輪`}>
        {Array.from({ length: rounds }, (_, i) => (
          <span
            key={i}
            className="size-2 rounded-full transition-colors"
            style={{ background: i < round ? PHASE_COLOR.focus : i === round && phase === "focus" ? "#fff" : "rgb(255 255 255 / 0.2)" }}
          />
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Ctl label="重設" disabled={locked} onClick={t.reset}>
          <RotateCcw className="size-5" />
        </Ctl>
        <button
          type="button"
          disabled={locked}
          aria-label={running ? "暫停" : "開始"}
          onClick={() => (running ? t.pause() : startTimer())}
          className="inline-flex size-14 items-center justify-center rounded-full text-black transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-50"
          style={{ background: color }}
        >
          {running ? <Pause className="size-6" /> : <Play className="size-6 translate-x-0.5" />}
        </button>
        <Ctl label="跳過" disabled={locked} onClick={t.skip}>
          <SkipForward className="size-5" />
        </Ctl>
        <TimerSettings locked={locked} />
      </div>

      {locked && <p className="text-xs text-white/55">跟著房間：計時由房間統一控制</p>}
      {taskId && (
        <p className="flex w-full items-center justify-between gap-2 rounded-xl bg-white/8 px-3 py-2 text-xs text-white/75">
          <span className="truncate">綁定待辦中</span>
          <button
            type="button"
            aria-label="取消綁定待辦"
            onClick={() => t.linkTask(undefined, undefined)}
            className="inline-flex size-6 items-center justify-center rounded-full hover:bg-white/15"
          >
            <X className="size-3" />
          </button>
        </p>
      )}
    </div>
  );
}

function Ctl({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-11 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function TimerSettings({ locked }: { locked: boolean }) {
  const minutes = useTimer((s) => s.minutes);
  const rounds = useTimer((s) => s.roundsBeforeLong);
  const autoB = useTimer((s) => s.autoStartBreaks);
  const autoF = useTimer((s) => s.autoStartFocus);
  const { configure } = useTimer.getState();
  const setMin = (p: Phase, v: number) => configure({ minutes: { ...minutes, [p]: Math.min(180, Math.max(1, v)) } });

  return (
    <Popover>
      <PopoverTrigger
        aria-label="計時設定"
        title="計時設定"
        disabled={locked}
        className="inline-flex size-11 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none disabled:opacity-40"
      >
        <Settings2 className="size-5" />
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-64 gap-1 p-3">
        {(["focus", "short", "long"] as Phase[]).map((p) => (
          <Stepper key={p} label={`${PHASE_LABEL[p]}（分）`} value={minutes[p]} onChange={(v) => setMin(p, v)} />
        ))}
        <Stepper label="長休前輪數" value={rounds} onChange={(v) => configure({ roundsBeforeLong: Math.min(12, Math.max(1, v)) })} />
        <label className="flex h-10 items-center justify-between text-sm">
          休息自動開始
          <Switch checked={autoB} onCheckedChange={(v) => configure({ autoStartBreaks: v })} />
        </label>
        <label className="flex h-10 items-center justify-between text-sm">
          專注自動開始
          <Switch checked={autoF} onCheckedChange={(v) => configure({ autoStartFocus: v })} />
        </label>
      </PopoverContent>
    </Popover>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex h-10 items-center justify-between text-sm">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" aria-label={`${label} 減少`} onClick={() => onChange(value - 1)} className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-white/10">
          <Minus className="size-4" />
        </button>
        <span className="w-7 text-center tabular-nums">{value}</span>
        <button type="button" aria-label={`${label} 增加`} onClick={() => onChange(value + 1)} className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-white/10">
          <Plus className="size-4" />
        </button>
      </span>
    </div>
  );
}
