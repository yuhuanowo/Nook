"use client";

import { useEffect, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { GripHorizontal } from "lucide-react";
import { Card, IconButton, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useWidgets, widgetVisible, type WidgetId, type WidgetPos } from "./store";
import { WIDGETS, type WidgetDef } from "./widgets";

const MARGIN = 8;
const nameOf = (id: string | number) => WIDGETS.find((w) => w.id === id)?.name ?? "小工具";

/** Screen-reader text for dragging with the keyboard (dnd-kit's defaults are English). */
const accessibility = {
  screenReaderInstructions: { draggable: "按空白鍵拿起，方向鍵移動，再按空白鍵放下；Esc 取消。" },
  announcements: {
    onDragStart: ({ active }: { active: { id: string | number } }) => `拿起「${nameOf(active.id)}」`,
    onDragOver: () => undefined,
    onDragMove: () => undefined,
    onDragEnd: ({ active }: { active: { id: string | number } }) => `「${nameOf(active.id)}」放好了`,
    onDragCancel: ({ active }: { active: { id: string | number } }) => `取消移動「${nameOf(active.id)}」`,
  },
};

function useViewport() {
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return vp;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, v), Math.max(lo, hi));

/**
 * Widgets over the scene: cards you drag anywhere (mouse, touch or keyboard). Ones
 * you haven't moved stack in the top-right corner; a moved one stays where you
 * left it, and a double-click sends it back to the stack. Which ones show, and in
 * which modes, is set in 設定 → 小工具.
 */
export function WidgetLayer() {
  const mode = useRoomPrefs((s) => s.mode);
  const show = useWidgets((s) => s.show);
  const pos = useWidgets((s) => s.pos);
  const vp = useViewport();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));

  const visible = WIDGETS.filter((w) => widgetVisible(show[w.id], mode));
  const stacked = visible.filter((w) => !pos[w.id]);
  const placed = visible.filter((w) => pos[w.id]);

  const onDragEnd = ({ active, delta }: DragEndEvent) => {
    const r = active.rect.current.initial;
    if (!r || (delta.x === 0 && delta.y === 0)) return;
    const x = clamp(r.left + delta.x, MARGIN, window.innerWidth - r.width - MARGIN);
    const y = clamp(r.top + delta.y, MARGIN, window.innerHeight - r.height - MARGIN);
    useWidgets.getState().place(active.id as WidgetId, { x: x / window.innerWidth, y: y / window.innerHeight });
  };

  if (!visible.length) return null;
  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd} accessibility={accessibility} autoScroll={false}>
      <div className="pointer-events-none absolute top-[calc(var(--edge)+48px)] right-[var(--edge)] flex w-60 flex-col gap-3 max-sm:top-20 max-sm:right-1/2 max-sm:translate-x-1/2 max-sm:gap-2">
        {stacked.map((w) => (
          <Widget key={w.id} def={w} />
        ))}
      </div>
      {placed.map((w) => (
        <Widget key={w.id} def={w} at={pos[w.id]!} vp={vp} />
      ))}
    </DndContext>
  );
}

function Widget({ def, at, vp }: { def: WidgetDef; at?: WidgetPos; vp?: { w: number; h: number } }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id: def.id });
  const node = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // a placed widget stays fully on screen even after the window shrinks
  const style: React.CSSProperties = { transform: CSS.Translate.toString(transform) };
  if (at && vp) {
    style.left = clamp(at.x * vp.w, MARGIN, vp.w - size.w - MARGIN);
    style.top = clamp(at.y * vp.h, MARGIN, vp.h - size.h - MARGIN);
  }

  return (
    <Card
      ref={(el: HTMLDivElement | null) => {
        node.current = el;
        setNodeRef(el);
      }}
      data-widget={def.id}
      // the whole card drags (not just the grip), except from its own buttons
      onPointerDown={(e: React.PointerEvent) => {
        if (!(e.target as HTMLElement).closest("button:not([data-grip])")) listeners?.onPointerDown?.(e);
      }}
      onDoubleClick={(e: React.MouseEvent) => {
        if (!(e.target as HTMLElement).closest("button")) useWidgets.getState().place(def.id, null);
      }}
      title="拖曳移動，雙擊放回右上角"
      style={style}
      className={cn(
        "nook-widget group pointer-events-auto relative touch-none rounded-3xl border-border bg-background/80 p-5 shadow-md backdrop-blur-xl select-none max-sm:p-4",
        // stacked ones share the column's width; a placed one is as wide as it needs
        at ? "absolute w-max min-w-60" : "w-full",
        isDragging ? "z-10 cursor-grabbing shadow-xl" : "cursor-grab",
      )}
    >
      <IconButton
        ref={setActivatorNodeRef}
        data-grip
        {...attributes}
        {...listeners}
        label={`移動「${def.name}」`}
        icon={<GripHorizontal />}
        className="nook-widget-ctl absolute top-0.5 left-1/2 h-5 w-10 -translate-x-1/2 cursor-grab rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [&_svg]:size-4"
      />
      <def.Body />
    </Card>
  );
}
