"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Card, IconButton, SegmentedSelect } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useWidgets, widgetVisible, type SizeKey, type WidgetId } from "./store";
import { CATEGORIES, SIZES, WIDGETS, sizeOf, type WidgetCategory } from "./widgets";
import { px } from "./grid";

const PREVIEW = 0.5;

/**
 * Edit mode's widget gallery (macOS "Edit Widgets" / iPadOS "+"): every widget
 * with a live preview in the size you pick. + puts it in the first free cell;
 * one already on screen can switch size here.
 */
export function WidgetGallery() {
  const mode = useRoomPrefs((s) => s.mode);
  const show = useWidgets((s) => s.show);
  const chosen = useWidgets((s) => s.size);
  const opts = useWidgets((s) => s.opts);
  const [cat, setCat] = useState<WidgetCategory>("time");
  const [pick, setPick] = useState<Partial<Record<WidgetId, SizeKey>>>({});

  return (
    <Card className="nook-gallery pointer-events-auto absolute bottom-[calc(var(--edge)-8px)] left-1/2 w-[min(100vw-2rem,1000px)] -translate-x-1/2 rounded-[28px] border-border bg-background/85 p-4 shadow-2xl backdrop-blur-xl max-sm:bottom-3">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold">小工具</h2>
          <SegmentedSelect options={CATEGORIES} value={cat} onChange={(v) => setCat(v as WidgetCategory)} />
        </div>
        <p className="text-xs text-muted-foreground max-sm:hidden">拖曳排列；按 − 移除，右鍵換大小；點空白處或按 Esc 完成。</p>
      </div>
      <ul className="-mx-3 -mt-2 flex gap-3 overflow-x-auto px-3 pt-3 pb-1">
        {WIDGETS.filter((w) => w.category === cat).map((w) => {
          const on = widgetVisible(show[w.id], mode);
          const size = pick[w.id] ?? sizeOf(w, chosen[w.id]);
          const s = SIZES[size];
          const choose = (v: SizeKey) => {
            setPick((p) => ({ ...p, [w.id]: v }));
            if (on) useWidgets.getState().setSize(w.id, v);
          };
          const add = () => {
            useWidgets.getState().setSize(w.id, size);
            useWidgets.getState().place(w.id, null);
            // in 氛圍 it belongs to 氛圍; added in 時鐘 / 專注 it stays on screen everywhere
            useWidgets.getState().setShow(w.id, mode === "ambient" ? "ambient" : "always");
          };
          return (
            <li key={w.id} className="flex w-[176px] shrink-0 flex-col gap-1.5 max-sm:w-[148px]">
              <div className="grid h-[92px] place-items-center max-sm:h-[76px]">
                <span className="relative">
                  {/* a live preview of the real widget (inert: it's a picture; the badge is the control) */}
                  <span inert aria-hidden className="pointer-events-none relative block overflow-hidden rounded-[14px] border border-border bg-background/80 shadow-sm" style={{ width: px(s.w) * PREVIEW, height: Math.min(84, px(s.h) * PREVIEW) }}>
                    <span className="absolute top-0 left-0 block origin-top-left p-4" style={{ width: px(s.w), height: px(s.h), scale: String(PREVIEW) }}>
                      <w.Body size={size} opts={opts[w.id] ?? {}} />
                    </span>
                  </span>
                  {/* on the preview's corner curve (14px radius → ≈4px in) */}
                  {on ? (
                    <span className="absolute -top-[9px] -right-[9px] grid size-[22px] place-items-center rounded-full bg-[var(--nook-accent)] text-white shadow-[0_1px_4px_rgb(0_0_0/0.5)]" aria-label={`「${w.name}」已在畫面上`}>
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <IconButton label={`加入「${w.name}」`} icon={<Plus />} onClick={add} className="absolute -top-[9px] -right-[9px] grid size-[22px] place-items-center rounded-full bg-white p-0 text-black shadow-[0_1px_4px_rgb(0_0_0/0.5)] hover:bg-white/90 hover:text-black [&_svg]:size-3 [&_svg]:stroke-[3]" />
                  )}
                </span>
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <p className="truncate text-sm font-medium">{w.name}</p>
                {w.sizes.length > 1 && (
                  <SegmentedSelect options={w.sizes.map((k) => ({ value: k, label: SIZES[k].label }))} value={size} onChange={(v) => choose(v as SizeKey)} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
