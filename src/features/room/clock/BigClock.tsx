"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Type } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger, Separator, Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { clockNow } from "@/lib/clock";
import { useRoomPrefs, type ClockFont, type ClockStyle } from "../store";
import { useLocale, useTranslations } from "next-intl";
import { currentLang, tr } from "@/i18n/translator";

/** the clock's styles, in the order ← → walks them (names: settings › clock.styles) */
export const CLOCK_STYLES: { id: ClockStyle }[] = [{ id: "classic" }, { id: "focused" }, { id: "stacked" }, { id: "analog" }, { id: "orbit" }, { id: "dial" }];

export const CLOCK_FONTS: { id: ClockFont; name: string; cls: string }[] = [
  { id: "geist", name: "Geist", cls: "font-clock-geist" },
  { id: "sono", name: "Sono", cls: "font-clock-sono" },
  { id: "courier", name: "Courier", cls: "font-clock-courier" },
  { id: "wenkai", name: "LXGW WenKai", cls: "font-clock-wenkai" },
  { id: "pixel", name: "Pixelify", cls: "font-clock-pixel" },
];
/** a face's name and a word about it, in the room's language (霞鶩文楷 keeps its Chinese name in Chinese) */
export const fontName = (f: (typeof CLOCK_FONTS)[number]) => (f.id === "wenkai" ? tr("settings")("clock.wenkaiName") : f.name);
export const fontNote = (f: (typeof CLOCK_FONTS)[number]) => tr("settings")(`clock.fonts.${f.id}`);

/** 霞鶩文楷 is big; fetch its stylesheet only when someone looks at or picks it. */
export function loadWenkai() {
  if (typeof document === "undefined" || document.getElementById("font-wenkai")) return;
  const l = document.createElement("link");
  l.id = "font-wenkai";
  l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?family=LXGW+WenKai+Mono+TC:wght@400;700&display=swap";
  document.head.appendChild(l);
}

export const FONT_CLASS = { pixel: "font-clock-pixel", sono: "font-clock-sono", geist: "font-clock-geist", courier: "font-clock-courier", wenkai: "font-clock-wenkai" } as const;
export const useClockFont = () => {
  const font = useRoomPrefs((s) => s.clockFont);
  useEffect(() => {
    if (font === "wenkai") loadWenkai();
  }, [font]);
  return FONT_CLASS[font] ?? FONT_CLASS.geist;
};

export function cycleClockStyle(step: 1 | -1) {
  const p = useRoomPrefs.getState();
  const i = CLOCK_STYLES.findIndex((s) => s.id === p.clockStyle);
  p.set({ clockStyle: CLOCK_STYLES[(i + step + CLOCK_STYLES.length) % CLOCK_STYLES.length].id });
}

/** Ticks on the second boundary so every digit flips together. */
function useSecond() {
  const [now, setNow] = useState(() => new Date(clockNow()));
  useEffect(() => {
    let id = 0;
    const tick = () => {
      setNow(new Date(clockNow()));
      id = window.setTimeout(tick, 1000 - (clockNow() % 1000) + 5);
    };
    id = window.setTimeout(tick, 1000 - (clockNow() % 1000) + 5);
    return () => window.clearTimeout(id);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");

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
  const index = Math.max(
    0,
    CLOCK_STYLES.findIndex((s) => s.id === style),
  );
  const now = useSecond();
  return (
    <div className="nook-bigclock pointer-events-none absolute inset-0 overflow-clip" data-clock-style={style}>
      <div className="nook-clock-strip flex h-full" style={{ width: `${CLOCK_STYLES.length * 100}vw`, transform: `translateX(${-index * 100}vw)` }}>
        {CLOCK_STYLES.map((s, i) => (
          <div key={s.id} className="grid h-full w-screen place-items-center" aria-hidden={i !== index}>
            {Math.abs(i - index) <= 1 && <Face style={s.id} now={now} />}
          </div>
        ))}
      </div>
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
          <Roll v={p.m} sixty />
          <Colon />
          <Secs v={p.s} />
          <AmPm v={p.ampm} />
        </p>
      );
    case "focused":
      return (
        <p className={cn("nook-face on-scene text-[calc(min(21vw,17rem)*var(--face-scale))]", font)} role="timer" aria-label={label} suppressHydrationWarning>
          <Hours v={p.h} />
          <Colon />
          <Roll v={p.m} sixty />
          <AmPm v={p.ampm} />
        </p>
      );
    case "stacked":
      return (
        <p className={cn("nook-face on-scene flex flex-col items-center text-[calc(min(34vw,28vh)*var(--face-scale))] leading-[.92]", font)} role="timer" aria-label={label} suppressHydrationWarning>
          <Hours v={p.h} />
          <Roll v={p.m} sixty />
        </p>
      );
    case "analog":
      return <Analog now={now} />;
    case "orbit":
      return <Orbit now={now} hour12={hour12} />;
    case "dial":
      return <Dial now={now} hour12={hour12} font={font} />;
  }
}

function Hours({ v }: { v: string }) {
  return (
    <span className="nook-hours">
      <Roll v={v} />
    </span>
  );
}

/**
 * Two digits that roll when they change: each digit sits in its own clipped
 * cell and the new one slides in (from below when counting up, from above when
 * counting down). Unchanged digits stay put, so nothing shifts sideways.
 */
export function Roll({ v, trend = 1 }: { v: string | number; sixty?: boolean; trend?: 1 | -1 }) {
  const text = String(v).padStart(2, "0");
  return (
    <span className="nook-roll" data-trend={trend}>
      {text.split("").map((ch, i) => (
        <span key={i} className="nook-digit">
          <span key={ch} className="nook-digit-in">
            {ch}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Seconds that step back when the room goes idle: the ticking digits fade into
 * a quiet "- -", so a clock left on screen stops pulling at the eye.
 */
export function Secs({ v, trend = 1 }: { v: string; trend?: 1 | -1 }) {
  return (
    <span className="nook-secs">
      <Roll v={v} sixty trend={trend} />
      <span className="nook-secs-rest" aria-hidden>
        <i />
        <i />
      </span>
    </span>
  );
}

function Colon() {
  return <span className="nook-colon" aria-hidden />;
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
          <g key={i} className={i === 2 ? "nook-secring" : undefined}>
            <circle r={g.r} fill="none" stroke="currentColor" strokeOpacity={0.14} strokeWidth={1} />
            {g.frac > 0.001 && (
              <path
                d={`M 0 ${-g.r} A ${g.r} ${g.r} 0 ${large} 1 ${x} ${y}`}
                fill="none"
                stroke={g.accent ? "var(--nook-accent)" : "currentColor"}
                strokeOpacity={g.accent ? 1 : 0.7}
                strokeWidth={1.4}
                strokeLinecap="round"
              />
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

/**
 * Two rings of numbers that turn instead of hands: minutes inside, seconds
 * outside, the current value always arriving at three o'clock where the
 * accent ring reads it. Angles keep growing through the day so a ring never
 * spins back at :00.
 */
function Dial({ now, hour12, font }: { now: Date; hour12: boolean; font: string }) {
  const p = parts(now, hour12);
  const secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const minOfDay = Math.floor(secOfDay / 60);
  const size = "calc(min(80vmin,30rem) * var(--face-scale))";
  const ring = (r: number, step: "s" | "m", turn: number, fs: number) => (
    <g className="nook-dial" style={{ transform: `rotate(${-turn * 6}deg)` }}>
      {Array.from({ length: 60 }, (_, i) => {
        const a = (i * 6 * Math.PI) / 180;
        const major = i % 5 === 0;
        const x = Math.cos(a);
        const y = Math.sin(a);
        return major ? (
          // labels stay upright while the ring turns: each one counter-rotates about itself
          <g key={i} transform={`translate(${x * r} ${y * r})`}>
            <text className="nook-dial" style={{ transform: `rotate(${turn * 6}deg)` }} textAnchor="middle" dominantBaseline="central" fontSize={fs} fontWeight={600} fill="currentColor" opacity={0.8}>
              {i}
            </text>
          </g>
        ) : (
          <line
            key={i}
            x1={x * (r - (step === "s" ? 2.5 : 2))}
            y1={y * (r - (step === "s" ? 2.5 : 2))}
            x2={x * (r + 2.5)}
            y2={y * (r + 2.5)}
            stroke="currentColor"
            strokeOpacity={0.35}
            strokeWidth={0.8}
          />
        );
      })}
    </g>
  );
  return (
    <svg viewBox="-120 -120 240 240" style={{ width: size, height: size }} className="on-scene-svg overflow-visible" role="img" aria-label={`${p.h}:${p.m}`}>
      <g className="nook-secring">{ring(102, "s", secOfDay, 10)}</g>
      {ring(68, "m", minOfDay, 11)}
      {/* the reading point: the exact minute in an accent bead, a tick on the seconds */}
      <circle cx={68} cy={0} r={13} fill="var(--nook-accent)" />
      <text x={68} y={0} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={700} fill="#fff" className={font}>
        {p.m}
      </text>
      <line className="nook-secring" x1={113} y1={0} x2={119} y2={0} stroke="var(--nook-accent)" strokeWidth={2.4} strokeLinecap="round" />
      <text x={0} y={0} textAnchor="middle" dominantBaseline="central" fontSize={42} fontWeight={600} fill="currentColor" className={font}>
        {p.h}
      </text>
      {p.ampm && (
        <text x={0} y={24} textAnchor="middle" fontSize={8} fill="currentColor" opacity={0.7}>
          {p.ampm}
        </text>
      )}
    </svg>
  );
}

/** "12 月 6 日 星期日" — shown above the clock while the room is idle, like a screensaver caption. */
export function dateText(now: Date) {
  if (currentLang() === "en") return now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return tr("room")("clock.date", { m: now.getMonth() + 1, d: now.getDate(), w: tr("room")(`clock.week.d${now.getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6}`) });
}

function StylePicker() {
  const t = useTranslations("room");
  const ts = useTranslations("settings");
  const style = useRoomPrefs((s) => s.clockStyle);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const label = ts(`clock.styles.${style}`);
  const set12 = (v: boolean) => useRoomPrefs.getState().set({ hour12: v });
  return (
    <div className="nook-ui nook-stylepicker pointer-events-auto absolute inset-x-0 top-[calc(50%+var(--face-half)+1.5rem)] flex justify-center">
      <Toolbar label={t("clock.styles")}>
        <ToolbarItem label={t("clock.prevStyle")} icon={<ChevronLeft />} onClick={() => cycleClockStyle(-1)} />
        <span className="min-w-14 px-1 text-center text-sm font-medium" aria-live="polite">
          {label}
        </span>
        <ToolbarItem label={t("clock.nextStyle")} icon={<ChevronRight />} onClick={() => cycleClockStyle(1)} />
        <Separator orientation="vertical" className="mx-1 h-5" />
        <FontMenu />
        <Separator orientation="vertical" className="mx-1 h-5" />
        <ToolbarItem label="24H" showLabel pressed={!hour12} onClick={() => set12(false)} className="px-3" />
        <ToolbarItem label="12H" showLabel pressed={hour12} onClick={() => set12(true)} className="px-3" />
      </Toolbar>
    </div>
  );
}

/** Pick the clock's typeface right where you see it; each option is drawn in its own face. */
function FontMenu() {
  const t = useTranslations("room");
  useLocale();
  const font = useRoomPrefs((s) => s.clockFont);
  const cur = CLOCK_FONTS.find((f) => f.id === font) ?? CLOCK_FONTS[0];
  return (
    <DropdownMenu onOpenChange={(o) => o && loadWenkai()}>
      <DropdownMenuTrigger asChild>
        <ToolbarItem label={t("clock.font")} icon={<Type />} className="px-3">
          <span className={cn("text-sm", cur.cls)}>{fontName(cur)}</span>
        </ToolbarItem>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top" className="w-56">
        <DropdownMenuRadioGroup value={font} onValueChange={(v) => useRoomPrefs.getState().set({ clockFont: v as ClockFont })}>
          {CLOCK_FONTS.map((f) => (
            <DropdownMenuRadioItem key={f.id} value={f.id}>
              <span className={cn("w-14 text-lg tabular-nums", f.cls)}>21:30</span>
              <span className="ml-2">{fontName(f)}</span>
              <span className="ml-auto pl-2 text-xs text-muted-foreground">{fontNote(f)}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
