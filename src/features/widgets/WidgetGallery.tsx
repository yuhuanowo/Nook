"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Card, IconButton, SegmentedSelect, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useWidgets, widgetVisible } from "./store";
import { CATEGORIES, SIZES, WIDGETS, sizeOf, type WidgetCategory } from "./widgets";
import { px } from "./grid";

const PREVIEW = 0.4;

/**
 * Edit mode's widget gallery (macOS "Edit Widgets" / iPadOS "+"): every widget
 * in every size it comes in, each a live preview with its own +. Adding puts it
 * in the first free cell; on one already on screen, + switches it to that size.
 */
export function WidgetGallery() {
  const mode = useRoomPrefs((s) => s.mode);
  const show = useWidgets((s) => s.show);
  const chosen = useWidgets((s) => s.size);
  const opts = useWidgets((s) => s.opts);
  const [cat, setCat] = useState<WidgetCategory>("time");

  return (
    <Card className="nook-gallery pointer-events-auto absolute bottom-[calc(var(--edge)-8px)] left-1/2 w-[min(100vw-2rem,1000px)] -translate-x-1/2 rounded-[28px] border-border bg-background/85 p-4 shadow-2xl backdrop-blur-xl max-sm:bottom-3">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold">小工具</h2>
          <SegmentedSelect options={CATEGORIES} value={cat} onChange={(v) => setCat(v as WidgetCategory)} />
        </div>
        <p className="text-xs text-muted-foreground max-sm:hidden">拖曳排列、拖右下角改大小、按 − 移除；點空白處或按 Esc 完成。</p>
      </div>
      <ul className="-mx-3 -mt-2 flex gap-7 overflow-x-auto px-3 pt-3 pb-1">
        {WIDGETS.filter((w) => w.category === cat).map((w) => {
          const on = widgetVisible(show[w.id], mode);
          const current = sizeOf(w, chosen[w.id]);
          const hasLarge = w.sizes.includes("l");
          return (
            <li key={w.id} className="flex shrink-0 flex-col gap-2">
              {/* every size side by side, macOS-style: pick the one you want by adding it */}
              <div className={cn("flex items-end gap-4", hasLarge ? "h-[136px]" : "h-[72px]")}>
                {w.sizes.map((k) => {
                  const s = SIZES[k];
                  const here = on && current === k;
                  const add = () => {
                    useWidgets.getState().setSize(w.id, k);
                    if (!on) {
                      useWidgets.getState().place(w.id, null);
                      // in 氛圍 it belongs to 氛圍; added in 時鐘 / 專注 it stays on screen everywhere
                      useWidgets.getState().setShow(w.id, mode === "ambient" ? "ambient" : "always");
                    }
                  };
                  return (
                    <span key={k} className="flex flex-col items-center gap-1">
                      <span className="relative">
                        {/* a live preview of the real widget (inert: it's a picture; the badge is the control) */}
                        <span
                          inert
                          aria-hidden
                          className={cn("pointer-events-none relative block overflow-hidden rounded-[12px] border bg-background/80 shadow-sm", here ? "border-[var(--nook-accent)]" : "border-border")}
                          style={{ width: px(s.w) * PREVIEW, height: px(s.h) * PREVIEW }}
                        >
                          <span className="absolute top-0 left-0 block origin-top-left p-4" style={{ width: px(s.w), height: px(s.h), scale: String(PREVIEW) }}>
                            <w.Body size={k} opts={opts[w.id] ?? {}} />
                          </span>
                        </span>
                        {/* on the preview's corner curve */}
                        {here ? (
                          <span className="absolute -top-[9px] -right-[9px] grid size-[22px] place-items-center rounded-full bg-[var(--nook-accent)] text-white shadow-[0_1px_4px_rgb(0_0_0/0.5)]" aria-label={`「${w.name}」（${s.label}）已在畫面上`}>
                            <Check className="size-3" strokeWidth={3} />
                          </span>
                        ) : (
                          <IconButton
                            label={on ? `「${w.name}」換成${s.label}` : `加入「${w.name}」（${s.label}）`}
                            icon={<Plus />}
                            onClick={add}
                            className="absolute -top-[9px] -right-[9px] grid size-[22px] place-items-center rounded-full bg-white p-0 text-black shadow-[0_1px_4px_rgb(0_0_0/0.5)] hover:bg-white/90 hover:text-black [&_svg]:size-3 [&_svg]:stroke-[3]"
                          />
                        )}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{s.label}</span>
                    </span>
                  );
                })}
              </div>
              <p className="text-sm font-medium">{w.name}</p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
