"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge, IconButton, SegmentedSelect, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs, type ClockStyle } from "../store";

export const CLOCK_STYLES: { id: ClockStyle; label: string }[] = [
  { id: "classic", label: "經典" },
  { id: "focused", label: "簡潔" },
  { id: "stacked", label: "直排" },
  { id: "analog", label: "指針" },
  { id: "orbit", label: "軌道" },
];

export const FONT_CLASS = { sono: "font-clock-sono", geist: "font-clock-geist", courier: "font-clock-courier", wenkai: "font-clock-wenkai" } as const;
export const useClockFont = () => FONT_CLASS[useRoomPrefs((s) => s.clockFont)] ?? FONT_CLASS.sono;

export function cycleClockStyle(step: 1 | -1) {
  const p = useRoomPrefs.getState();
  const i = CLOCK_STYLES.findIndex((s) => s.id === p.clockStyle);
  p.set({ clockStyle: CLOCK_STYLES[(i + step + CLOCK_STYLES.length) % CLOCK_STYLES.length].id });
}

/** Ticks on the second boundary so every digit flips together. */
function useSecond() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let id = 0;
    const tick = () => {
      setNow(new Date());
      id = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    id = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    return () => window.clearTimeout(id);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

function parts(d: Date, hour12: boolean) {
  const h = hour12 ? d.getHours() % 12 || 12 : d.getHours();
  return { h: pad(h), m: pad(d.getMinutes()), s: pad(d.getSeconds()), ampm: hour12 ? (d.getHours() < 12 ? "AM" : "PM") : "" };
}

/**
 * The home screen: one big clock, five ways to draw it. Styles sit side by side
 * on a strip that slides with a spring, so changing style feels like turning a
 * dial rather than swapping a picture. Selector and date fade with the rest of
 * the UI when the room goes idle.
 */
export function BigClock() {
  const style = useRoomPrefs((s) => s.clockStyle);
  const index = Math.max(0, CLOCK_STYLES.findIndex((s) => s.id === style));
  const now = useSecond();
  return (
    <div className="nook-bigclock pointer-events-none absolute inset-0 overflow-hidden" data-clock-style={style}>
      <div className="nook-clock-strip flex h-full" style={{ width: `${CLOCK_STYLES.length * 100}vw`, transform: `translateX(${-index * 100}vw)` }}>
        {CLOCK_STYLES.map((s, i) => (
          <div key={s.id} className="grid h-full w-screen place-items-center" aria-hidden={i !== index}>
            {Math.abs(i - index) <= 1 && <Face style={s.id} now={now} />}
          </div>
        ))}
      </div>
      <DateLine now={now} />
      <StylePicker />
    </div>
  );
}

function Face({ style, now }: { style: ClockStyle; now: Date }) {
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const p = parts(now, hour12);
  const label = `${p.h}:${p.m}`;
  switch (style) {
    case "classic":
      return (
        <p className={cn("nook-face on-scene text-[calc(min(15vw,15rem)*var(--face-scale))]", font)} role="timer" aria-label={label} suppressHydrationWarning>
          <Hours v={p.h} />
          <Colon />
          {p.m}
          <Colon />
          {p.s}
          <AmPm v={p.ampm} />
        </p>
      );
    case "focused":
      return (
        <p className={cn("nook-face on-scene text-[calc(min(21vw,17rem)*var(--face-scale))]", font)} role="timer" aria-label={label} suppressHydrationWarning>
          <Hours v={p.h} />
          <Colon />
          {p.m}
          <AmPm v={p.ampm} />
        </p>
      );
    case "stacked":
      return (
        <p className={cn("nook-face on-scene flex flex-col items-center text-[calc(min(34vw,28vh)*var(--face-scale))] leading-[.92]", font)} role="timer" aria-label={label} suppressHydrationWarning>
          <Hours v={p.h} />
          <span>{p.m}</span>
        </p>
      );
    case "analog":
      return <Analog now={now} />;
    case "orbit":
      return <Orbit now={now} hour12={hour12} />;
  }
}

function Hours({ v }: { v: string }) {
  return <span className="nook-hours">{v}</span>;
}

function Colon() {
  return <span className="nook-colon">:</span>;
}

function AmPm({ v }: { v: string }) {
  if (!v) return null;
  return <span className="ml-[.1em] align-top text-[.22em] font-medium tracking-normal opacity-70">{v}</span>;
}

/** Dial with 60 ticks; hands rotate on whole seconds (a quiet tick, no sweep). */
function Analog({ now }: { now: Date }) {
  // angles keep growing through the day so a hand never spins backwards at :00
  const sec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const s = sec;
  const m = sec / 60;
  const h = sec / 3600;
  const size = "calc(min(70vmin,22rem) * var(--face-scale))";
  return (
    <svg viewBox="-110 -110 220 220" style={{ width: size, height: size }} className="on-scene-svg overflow-visible" role="img" aria-label={`${pad(now.getHours())}:${pad(now.getMinutes())}`}>
      {Array.from({ length: 60 }, (_, i) => {
        const major = i % 5 === 0;
        const a = (i / 60) * Math.PI * 2;
        return <circle key={i} cx={Math.sin(a) * 100} cy={-Math.cos(a) * 100} r={major ? 2.6 : 1} fill="currentColor" opacity={major ? 0.95 : 0.4} />;
      })}
      <g className="nook-hand" style={{ transform: `rotate(${h * 30}deg)` }}>
        <line y1={6} y2={-52} stroke="currentColor" strokeWidth={5} strokeLinecap="round" />
      </g>
      <g className="nook-hand" style={{ transform: `rotate(${m * 6}deg)` }}>
        <line y1={8} y2={-80} stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" />
      </g>
      <g className="nook-hand nook-hand-s" style={{ transform: `rotate(${s * 6}deg)` }}>
        <line y1={16} y2={-90} stroke="var(--nook-accent)" strokeWidth={1.6} strokeLinecap="round" />
      </g>
      <circle r={4} fill="var(--nook-accent)" />
    </svg>
  );
}

/** Three orbits — hours outside, seconds inside — each carrying its value on a bead. */
function Orbit({ now, hour12 }: { now: Date; hour12: boolean }) {
  const p = parts(now, hour12);
  const rings = [
    { r: 100, frac: (now.getHours() % 12) / 12 + now.getMinutes() / 720, text: p.h, bead: 15, fs: 15, accent: true },
    { r: 68, frac: now.getMinutes() / 60, text: p.m, bead: 11, fs: 11, accent: false },
    { r: 36, frac: now.getSeconds() / 60, text: p.s, bead: 8.5, fs: 8, accent: false },
  ];
  const size = "calc(min(76vmin,24rem) * var(--face-scale))";
  return (
    <svg viewBox="-120 -120 240 240" style={{ width: size, height: size }} className="on-scene-svg overflow-visible" role="img" aria-label={`${p.h}:${p.m}`}>
      <circle r={112} fill="rgb(0 0 0 / .28)" />
      {rings.map((g, i) => {
        const a = g.frac * Math.PI * 2;
        const x = Math.sin(a) * g.r;
        const y = -Math.cos(a) * g.r;
        const large = g.frac > 0.5 ? 1 : 0;
        return (
          <g key={i}>
            <circle r={g.r} fill="none" stroke="currentColor" strokeOpacity={0.14} strokeWidth={1} />
            {g.frac > 0.001 && (
              <path d={`M 0 ${-g.r} A ${g.r} ${g.r} 0 ${large} 1 ${x} ${y}`} fill="none" stroke={g.accent ? "var(--nook-accent)" : "currentColor"} strokeOpacity={g.accent ? 1 : 0.7} strokeWidth={1.4} strokeLinecap="round" />
            )}
            <g style={{ transform: `translate(${x}px, ${y}px)` }} className="nook-bead">
              <circle r={g.bead} fill={g.accent ? "var(--nook-accent)" : "rgb(245 245 245)"} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={g.fs} fontWeight={600} fill={g.accent ? "#fff" : "#111"} className="font-clock-sono">
                {g.text}
              </text>
            </g>
          </g>
        );
      })}
      <circle r={2} fill="currentColor" />
    </svg>
  );
}

/** The date only shows while the room is idle, like a screensaver caption. */
function DateLine({ now }: { now: Date }) {
  return (
    <p className="nook-dateline on-scene pointer-events-none absolute inset-x-0 top-[calc(50%-var(--face-half)-4.5rem)] text-center text-base font-medium text-white/80" suppressHydrationWarning>
      {now.getMonth() + 1} 月 {now.getDate()} 日 · 週{WEEK[now.getDay()]}
    </p>
  );
}

function StylePicker() {
  const style = useRoomPrefs((s) => s.clockStyle);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const label = CLOCK_STYLES.find((s) => s.id === style)?.label ?? "";
  return (
    <div className="nook-ui pointer-events-auto absolute inset-x-0 top-[calc(50%+var(--face-half)+1.5rem)] flex flex-col items-center gap-2">
      <p className="on-scene text-xs text-white/70">選一個時鐘樣式</p>
      <div className="flex items-center gap-1">
        <IconButton label="上一個樣式（←）" icon={<ChevronLeft className="size-4" />} onClick={() => cycleClockStyle(-1)} className="rounded-full text-white/70" />
        <Badge className="min-w-16 justify-center">{label}</Badge>
        <IconButton label="下一個樣式（→）" icon={<ChevronRight className="size-4" />} onClick={() => cycleClockStyle(1)} className="rounded-full text-white/70" />
      </div>
      <SegmentedSelect
        options={[
          { value: "24", label: "24H" },
          { value: "12", label: "12H" },
        ]}
        value={hour12 ? "12" : "24"}
        onChange={(v) => useRoomPrefs.getState().set({ hour12: v === "12" })}
      />
    </div>
  );
}
