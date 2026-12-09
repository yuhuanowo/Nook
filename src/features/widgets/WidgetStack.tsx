"use client";

import { useEffect, useRef, useState } from "react";
import { Minus } from "lucide-react";
import { Card, IconButton, cn } from "@yuhuanowo/yunui";
import type { SizeKey, WidgetId, WidgetOpts } from "./store";
import { SIZES, type WidgetDef } from "./widgets";
import { px } from "./grid";

const ROTATE_MS = 15_000;

/** A stack shows each widget at its largest size (large, else medium, else small). */
export const stackSize = (def: WidgetDef): SizeKey => (def.sizes.includes("l") ? "l" : def.sizes.includes("m") ? "m" : "s");
/** The stack's slot: as wide as a medium widget, as tall as a large one. */
export const STACK_W = px(2);
export const STACK_H = px(2);

/**
 * The 時鐘 page's Smart Stack (iOS StandBy): every home widget shares one slot,
 * shown one at a time. Scroll, swipe or ↑ ↓ to flip; it turns over on its own
 * every 15 s (not while you hover or use it). Dots on the side say where you are.
 */
export function WidgetStack({
  items,
  editing,
  style,
  onMenu,
  onRemove,
}: {
  items: { def: WidgetDef; opts: WidgetOpts }[];
  editing: boolean;
  style: React.CSSProperties;
  onMenu: (id: WidgetId, x: number, y: number) => void;
  onRemove: (id: WidgetId) => void;
}) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [hold, setHold] = useState(false);
  const wheel = useRef({ acc: 0, at: 0 });
  const swipe = useRef<{ y: number; id: number } | null>(null);
  const n = items.length;
  const i = n ? ((index % n) + n) % n : 0;
  const go = (d: 1 | -1) => {
    setDir(d);
    setIndex((x) => x + d);
  };

  // Smart Rotate: turn over by itself, unless someone is looking closely or editing
  useEffect(() => {
    if (n < 2 || hold || editing) return;
    const t = window.setInterval(() => go(1), ROTATE_MS);
    return () => window.clearInterval(t);
  }, [n, hold, editing]);

  if (!n) return null;
  const { def, opts } = items[i];
  const size = stackSize(def);
  const s = SIZES[size];
  const w = px(s.w);
  const h = px(s.h);

  return (
    <div
      className="nook-stack pointer-events-auto absolute flex items-center gap-2.5 max-sm:flex-col"
      style={style}
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
    >
      <div
        role="group"
        aria-roledescription="堆疊"
        aria-label={`小工具堆疊：${def.name}（${i + 1}／${n}），上下鍵切換`}
        tabIndex={0}
        className="relative grid outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[28px]"
        style={{ width: STACK_W, height: STACK_H, placeItems: "center" }}
        onWheel={(e) => {
          const now = Date.now();
          const wv = wheel.current;
          wv.acc += e.deltaY;
          if (now - wv.at > 450 && Math.abs(wv.acc) > 40) {
            go(wv.acc > 0 ? 1 : -1);
            wv.acc = 0;
            wv.at = now;
          }
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          swipe.current = { y: e.clientY, id: e.pointerId };
        }}
        onPointerUp={(e) => {
          const sw = swipe.current;
          swipe.current = null;
          if (!sw || sw.id !== e.pointerId) return;
          const dy = e.clientY - sw.y;
          if (Math.abs(dy) > 36) go(dy < 0 ? 1 : -1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), go(1));
          if (e.key === "ArrowUp") (e.preventDefault(), go(-1));
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu(def.id, e.clientX, e.clientY);
        }}
      >
        <Card
          key={`${def.id}-${index}`}
          data-widget={def.id}
          data-size={size}
          data-stack
          className="nook-widget nook-stack-card relative touch-pan-x overflow-visible rounded-[28px] border-border bg-background/80 p-0 shadow-md backdrop-blur-xl select-none"
          style={{ width: w, height: h, "--stack-dir": dir } as React.CSSProperties}
        >
          {editing && (
            <IconButton
              label={`移除「${def.name}」`}
              icon={<Minus />}
              onClick={() => onRemove(def.id)}
              className="nook-widget-remove absolute -top-[3px] -left-[3px] z-20 grid size-[22px] place-items-center rounded-full bg-[#48484a] p-0 text-white shadow-[0_1px_4px_rgb(0_0_0/0.5)] hover:bg-[#5a5a5e] hover:text-white [&_svg]:size-3 [&_svg]:stroke-[3]"
            />
          )}
          <div className={cn("nook-widget-body h-full overflow-hidden rounded-[inherit] p-4", editing && "pointer-events-none")}>
            <def.Body size={size} opts={opts} />
          </div>
        </Card>
      </div>
      {n > 1 && (
        <div className="nook-stack-dots flex flex-col items-center gap-1.5 max-sm:flex-row" aria-hidden>
          {items.map((it, k) => (
            <span key={it.def.id} className={cn("size-1.5 rounded-full bg-white transition-all duration-300", k === i ? "h-4 opacity-90 max-sm:h-1.5 max-sm:w-4" : "opacity-35")} />
          ))}
        </div>
      )}
    </div>
  );
}
