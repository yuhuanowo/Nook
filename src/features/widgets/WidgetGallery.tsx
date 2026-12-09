"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Card, IconButton, SegmentedSelect } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useWidgets, widgetVisible, type SizeKey, type WidgetId } from "./store";
import { SIZES, WIDGETS, sizeOf } from "./widgets";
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
  const [pick, setPick] = useState<Partial<Record<WidgetId, SizeKey>>>({});

  return (
    <Card className="nook-gallery pointer-events-auto absolute bottom-[calc(var(--edge)-8px)] left-1/2 w-[min(100vw-2rem,1000px)] -translate-x-1/2 rounded-[28px] border-border bg-background/85 p-4 shadow-2xl backdrop-blur-xl max-sm:bottom-3">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">小工具</h2>
        <p className="text-xs text-muted-foreground max-sm:hidden">拖曳排列；按 − 移除，右鍵換大小；點空白處或按 Esc 完成。</p>
      </div>
      <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
        {WIDGETS.map((w) => {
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
              <div className="relative">
                {/* a live preview (inert: it's a picture; the + is the control) */}
                <div inert aria-hidden className="grid h-[88px] place-items-center rounded-2xl bg-muted/40 max-sm:h-[72px]">
                  <span className="pointer-events-none relative overflow-hidden rounded-[14px] border border-border bg-background/80 shadow-sm" style={{ width: px(s.w) * PREVIEW, height: Math.min(80, px(s.h) * PREVIEW) }}>
                    <span className="absolute top-0 left-0 block origin-top-left p-4" style={{ width: px(s.w), height: px(s.h), scale: String(PREVIEW) }}>
                      <w.Body size={size} />
                    </span>
                  </span>
                </div>
                {on ? (
                  <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-[var(--nook-accent)] text-white" aria-label={`「${w.name}」已在畫面上`}>
                    <Check className="size-3.5" />
                  </span>
                ) : (
                  <IconButton label={`加入「${w.name}」`} icon={<Plus />} onClick={add} className="absolute top-1 right-1 size-7 rounded-full bg-foreground p-0 text-background shadow-md hover:bg-foreground/90 hover:text-background [&_svg]:size-4" />
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">{w.name}</p>
                {w.sizes.length > 1 && (
                  <SegmentedSelect options={w.sizes.map((k) => ({ value: k, label: SIZES[k].label }))} value={size} onChange={(v) => choose(v as SizeKey)} className="shrink-0" />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
