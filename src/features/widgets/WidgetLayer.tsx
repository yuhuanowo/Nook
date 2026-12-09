"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { GripHorizontal } from "lucide-react";
import { Card, IconButton, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useWidgets, widgetVisible, type WidgetId } from "./store";
import { WIDGETS, type WidgetDef } from "./widgets";
import { STEP, boxOf, gridFor, layout, snap, type Cell, type Grid } from "./grid";

const nameOf = (id: string | number) => WIDGETS.find((w) => w.id === id)?.name ?? "小工具";

/** Screen-reader text for moving with the keyboard (dnd-kit's defaults are English). */
const accessibility = {
  screenReaderInstructions: { draggable: "按空白鍵拿起，方向鍵一次移一格，再按空白鍵放下；Esc 取消。" },
  announcements: {
    onDragStart: ({ active }: { active: { id: string | number } }) => `拿起「${nameOf(active.id)}」`,
    onDragOver: () => undefined,
    onDragMove: () => undefined,
    onDragEnd: ({ active }: { active: { id: string | number } }) => `「${nameOf(active.id)}」放好了`,
    onDragCancel: ({ active }: { active: { id: string | number } }) => `取消移動「${nameOf(active.id)}」`,
  },
};

const KEY_STEPS: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
/** Arrow keys move a whole cell, like rearranging a home screen. */
const byCell: KeyboardCoordinateGetter = (e, { currentCoordinates: p }) => {
  const d = KEY_STEPS[e.code];
  if (!d) return undefined;
  e.preventDefault();
  return { x: p.x + d[0], y: p.y + d[1] };
};

function useGrid(): Grid | null {
  const [g, setG] = useState<Grid | null>(null);
  useEffect(() => {
    const on = () => {
      const edge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--edge")) || 40;
      setG(gridFor(window.innerWidth, window.innerHeight, edge, window.innerWidth < 640));
    };
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return g;
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * Widgets over the scene, on a home-screen grid: each one has a fixed size in
 * cells and always sits on the grid. While you drag one the grid shows and the
 * spot it will land in lights up; drop it on another and that one moves to the
 * nearest free spot. Which widgets show, and in which modes, is set in 設定 → 小工具.
 */
export function WidgetLayer() {
  const mode = useRoomPrefs((s) => s.mode);
  const show = useWidgets((s) => s.show);
  const pos = useWidgets((s) => s.pos);
  const grid = useGrid();
  const [drag, setDrag] = useState<{ id: WidgetId; to: Cell } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: byCell }));

  const visible = useMemo(() => WIDGETS.filter((w) => widgetVisible(show[w.id], mode)), [show, mode]);
  const cells = useMemo(() => (grid ? layout(visible.map((w) => ({ id: w.id, size: w.size, want: pos[w.id] ?? null })), grid) : null), [visible, pos, grid]);

  const target = (e: DragMoveEvent | DragEndEvent) => {
    const r = e.active.rect.current.translated;
    const def = WIDGETS.find((w) => w.id === e.active.id);
    return r && def && grid ? snap(r.left, r.top, def.size, grid) : null;
  };

  const onDragMove = (e: DragMoveEvent) => {
    const to = target(e);
    if (to && (drag?.to.c !== to.c || drag?.to.r !== to.r)) setDrag({ id: e.active.id as WidgetId, to });
  };
  const onDragEnd = (e: DragEndEvent) => {
    const to = target(e);
    setDrag(null);
    if (!to || !grid || !cells) return;
    const id = e.active.id as WidgetId;
    // the dropped one gets its cell; everyone else keeps theirs or moves to the nearest free one
    const items = [
      { id, size: WIDGETS.find((w) => w.id === id)!.size, want: to },
      ...visible.filter((w) => w.id !== id).map((w) => ({ id: w.id, size: w.size, want: cells.get(w.id) ?? null })),
    ];
    useWidgets.getState().placeAll(Object.fromEntries(layout(items, grid)));
  };

  if (!visible.length || !grid || !cells) return null;
  const dragged = drag ? WIDGETS.find((w) => w.id === drag.id) : null;
  return (
    <DndContext sensors={sensors} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)} accessibility={accessibility} autoScroll={false}>
      {drag && dragged && <GridGuide grid={grid} landing={boxOf(drag.to, dragged.size, grid)} />}
      {visible.map((w) => (
        <Widget key={w.id} def={w} box={boxOf(cells.get(w.id)!, w.size, grid)} />
      ))}
    </DndContext>
  );
}

/** The grid while dragging: faint cells, and where the widget will land. */
function GridGuide({ grid, landing }: { grid: Grid; landing: Box }) {
  const cells: Box[] = [];
  for (let c = 0; c < grid.cols; c++) for (let r = 0; r < grid.rows; r++) cells.push(boxOf({ c, r }, { w: 1, h: 1 }, grid));
  return (
    <div className="nook-gridguide pointer-events-none absolute inset-0" aria-hidden>
      {cells.map((b, i) => (
        <span key={i} className="absolute rounded-3xl border border-dashed border-white/20" style={b} />
      ))}
      <span className="absolute rounded-3xl border border-white/55 bg-white/10 transition-[left,top] duration-150 ease-out" style={landing} />
    </div>
  );
}

function Widget({ def, box }: { def: WidgetDef; box: Box }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id: def.id });
  const node = useRef<HTMLDivElement | null>(null);
  const last = useRef<DOMRect | null>(null);

  // FLIP: when the widget's cell changes (a drop, a push, a resize) it glides there
  // instead of jumping; a dropped one glides from where you let go into its cell
  useLayoutEffect(() => {
    const el = node.current;
    if (!el) return;
    const now = el.getBoundingClientRect();
    const prev = last.current;
    last.current = now;
    if (!prev || transform) return;
    const dx = prev.left - now.left;
    const dy = prev.top - now.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
  });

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
      title="拖曳到別的格子；雙擊放回預設位置"
      style={{ ...box, transform: CSS.Translate.toString(transform) }}
      className={cn(
        "nook-widget group pointer-events-auto absolute touch-none overflow-hidden rounded-3xl border-border bg-background/80 px-4 pt-5 pb-3 shadow-md backdrop-blur-xl select-none",
        isDragging ? "z-20 cursor-grabbing shadow-2xl" : "cursor-grab",
      )}
    >
      <IconButton
        ref={setActivatorNodeRef}
        data-grip
        {...attributes}
        {...listeners}
        label={`移動「${def.name}」`}
        icon={<GripHorizontal />}
        className="nook-widget-ctl absolute top-0.5 left-1/2 z-10 h-5 w-10 -translate-x-1/2 cursor-grab rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [&_svg]:size-4"
      />
      <def.Body />
    </Card>
  );
}
