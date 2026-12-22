"use client";

import { useEffect, useRef } from "react";
import { getMusicBars } from "@/engines/audio/graph";
import { cn } from "@yuhuanowo/yunui";

const MIN = 0.22;

/**
 * The "now playing" bars.
 *
 * - Music Nook makes itself (generated, own files): the real levels, from an
 *   analyser on the music channel.
 * - Spotify / YouTube play inside their own iframes, and a browser never lets a
 *   page read another site's audio (Spotify's audio-analysis API is closed to
 *   new apps too). They get iOS-style motion instead — the same idea as the
 *   Music app's equaliser, which isn't the real signal either: each bar follows
 *   a few sine waves at its own unrelated rates, so they never move in lockstep
 *   or loop visibly, eased so they glide.
 *
 * Bars change height (not scaleY), so their rounded caps stay round at any size.
 */
export function MusicBars({ count = 5, playing, live = true, className }: { count?: number; playing: boolean; live?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const bars = [...el.children] as HTMLElement[];
    const set = (i: number, v: number) => (bars[i].style.height = `${Math.round((MIN + Math.min(1, v) * (1 - MIN)) * 100)}%`);
    if (!playing) {
      bars.forEach((_, i) => set(i, 0));
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bars.forEach((_, i) => set(i, [0.5, 0.8, 0.35, 0.65, 0.45][i % 5]));
      return;
    }
    // per bar: three rates and phases, picked once (golden-ratio spacing keeps them unrelated)
    const waves = bars.map((_, i) => [0, 1, 2].map((k) => ({ f: 1.3 + ((i * 0.618 + k * 0.382) % 1) * (2.6 + k * 1.7), p: (i * 2.399 + k * 1.1) % (Math.PI * 2) })));
    const cur = bars.map(() => 0.3);
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const real = live ? getMusicBars(count) : null;
      const t = (now - t0) / 1000;
      bars.forEach((_, i) => {
        let target: number;
        if (real) target = Math.min(1, real[i] * 1.15);
        else {
          const w = waves[i];
          // 0..1, mostly mid-high like a song's body, with the odd dip
          target = 0.55 + 0.3 * Math.sin(t * w[0].f + w[0].p) + 0.17 * Math.sin(t * w[1].f + w[1].p) + 0.1 * Math.sin(t * w[2].f + w[2].p);
        }
        // glide: quick up, softer down (like a level meter)
        const k = target > cur[i] ? 0.35 : 0.12;
        cur[i] += (Math.max(0, Math.min(1, target)) - cur[i]) * k;
        set(i, cur[i]);
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, live, count]);
  return (
    <div ref={ref} aria-hidden className={cn("nook-bars flex h-full items-end justify-center gap-[14%]", className)}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="nook-bar-i block min-w-[2px] flex-1 rounded-full bg-current" style={{ height: `${MIN * 100}%` }} />
      ))}
    </div>
  );
}
