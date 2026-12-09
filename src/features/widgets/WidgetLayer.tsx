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
import { GripHorizontal, Minus } from "lucide-react";
import {
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  IconButton,
  Toolbar,
  ToolbarItem,
  cn,
} from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { stackOrder, useWidgets, widgetVisible, type SizeKey, type WidgetId, type WidgetOpts, type WidgetShow } from "./store";
import { SIZES, WIDGETS, optOf, sizeOf, type WidgetDef } from "./widgets";
import { GAP, STEP, boxOf, gridFor, layout, snap, type Cell, type Grid } from "./grid";
import { WidgetGallery } from "./WidgetGallery";
import { STACK_H, STACK_W, WidgetStack } from "./WidgetStack";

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

function useGrid(phoneHome: boolean): Grid | null {
  const [g, setG] = useState<Grid | null>(null);
  useEffect(() => {
    const on = () => {
      const edge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--edge")) || 40;
      const phone = window.innerWidth < 640;
      setG(gridFor(window.innerWidth, window.innerHeight, edge, phone, phone && phoneHome));
    };
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [phoneHome]);
  return g;
}

/**
 * The home screen (時鐘) with widgets is laid out like StandBy: the big clock
 * moves to the middle of the space the widgets leave, and shrinks only if it
 * must. Phones: the clock rises to the top half. Published as CSS variables the
 * stage reads (--home-x, --home-y, --home-s) and a flag (data-home-widgets).
 */
function useHomeFit(boxes: Box[] | null, home: boolean) {
  const clockStyle = useRoomPrefs((s) => s.clockStyle);
  const clockFont = useRoomPrefs((s) => s.clockFont);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const clear = () => {
      delete root.dataset.homeWidgets;
      for (const v of ["--home-x", "--home-y", "--home-s"]) root.style.removeProperty(v);
    };
    if (!home || !boxes?.length) return clear();
    const fit = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const edge = parseFloat(getComputedStyle(root).getPropertyValue("--edge")) || 40;
      const face = [...document.querySelectorAll<HTMLElement>(".nook-stage .nook-face, .nook-stage svg[role=img]")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > 0 && r.left < vw;
      });
      const s0 = parseFloat(root.style.getPropertyValue("--home-s")) || 1;
      const natural = face ? face.getBoundingClientRect().width / s0 : vw * 0.6;
      root.dataset.homeWidgets = "true";
      if (vw < 640) {
        root.style.setProperty("--home-x", "0px");
        root.style.setProperty("--home-y", `${Math.round(vh * 0.24 - vh / 2)}px`);
        root.style.setProperty("--home-s", String(Math.min(1, (vw - 2 * edge) / natural, 0.9)));
        return;
      }
      const left = Math.min(...boxes.map((b) => b.left));
      const avail = left - edge - 48;
      root.style.setProperty("--home-x", `${Math.round(edge + avail / 2 - vw / 2)}px`);
      root.style.setProperty("--home-y", "0px");
      root.style.setProperty("--home-s", String(Math.max(0.45, Math.min(1, (avail - 32) / natural))));
    };
    fit();
    // fonts and clock styles change the face's width
    const t = window.setTimeout(fit, 400);
    return () => window.clearTimeout(t);
  }, [boxes, home, clockStyle, clockFont]);
  useEffect(() => () => {
    const root = document.documentElement;
    delete root.dataset.homeWidgets;
  }, []);
}

type Box = { left: number; top: number; width: number; height: number };
const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* iOS-ish curves: a drop springs with a little overshoot; removal shrinks away quickly */
const SPRING = "cubic-bezier(.34,1.32,.5,1)";

/** Shrink a widget away before it's removed (iOS: it pops out). */
export function removeWidget(id: WidgetId) {
  const el = document.querySelector<HTMLElement>(`[data-widget="${id}"]`);
  const done = () => useWidgets.getState().setShow(id, "off");
  if (!el || REDUCED()) return done();
  el.animate([{ scale: "1", opacity: 1 }, { scale: "0.4", opacity: 0 }], { duration: 220, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished.then(done, done);
}

/**
 * Widgets over the scene, the way iPadOS / macOS do them:
 * - a home-screen grid; each widget is small (1×1), medium (2×1) or large (2×2)
 * - drag one and the others make room while you drag; let go and it springs into its cell
 * - edit mode (long-press, right-click → 編輯小工具, 設定, ⌘K): they wiggle, show a remove
 *   badge, and the gallery at the bottom adds widgets in the size you pick
 * - right-click any widget for its sizes and 移除
 */
export function WidgetLayer() {
  const mode = useRoomPrefs((s) => s.mode);
  const show = useWidgets((s) => s.show);
  const sizes = useWidgets((s) => s.size);
  const pos = useWidgets((s) => s.pos);
  const allOpts = useWidgets((s) => s.opts);
  const editing = useWidgets((s) => s.editing);
  const grid = useGrid(false);
  const [drag, setDrag] = useState<{ id: WidgetId; to: Cell } | null>(null);
  // the widget just dropped: where it was let go, relative to its new cell, so it springs in from there
  const [settle, setSettle] = useState<{ id: WidgetId; dx: number; dy: number; n: number } | null>(null);
  const [menu, setMenu] = useState<{ id: WidgetId; x: number; y: number } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: byCell }));

  // 時鐘: every widget on it lives in the Smart Stack; elsewhere only 每個模式 ones float on the grid
  const home = mode === "home";
  const visible = useMemo(
    () => (home ? [] : WIDGETS.filter((w) => widgetVisible(show[w.id], mode)).map((w) => ({ def: w, size: sizeOf(w, sizes[w.id]) }))),
    [show, mode, sizes, home],
  );
  const order = useWidgets((s) => s.order);
  const stack = useMemo(() => {
    if (!home) return [];
    // the big clock is the home screen's hero: the 時鐘 widget would only repeat it
    const ids = WIDGETS.filter((w) => w.id !== "clock" && widgetVisible(show[w.id], "home")).map((w) => w.id);
    return stackOrder(ids, order).map((id) => ({ def: WIDGETS.find((w) => w.id === id)!, opts: allOpts[id] ?? {} }));
  }, [home, show, order, allOpts]);
  // the widget you last resized keeps its spot; the rest make room around it
  const [prio, setPrio] = useState<WidgetId | null>(null);
  const cells = useMemo(() => {
    if (!grid) return null;
    const ordered = prio ? [...visible.filter((v) => v.def.id === prio), ...visible.filter((v) => v.def.id !== prio)] : visible;
    return layout(ordered.map((v) => ({ id: v.def.id, size: SIZES[v.size], want: pos[v.def.id] ?? null })), grid);
  }, [visible, pos, grid, prio]);

  /** Drag the corner: switch to another size, keeping the top-left corner where it is. */
  const resize = (id: WidgetId, to: SizeKey) => {
    const cur = cells?.get(id);
    const from = sizeKeyOf(id);
    if (!cur || to === from) return;
    const c = Math.max(0, cur.c - (SIZES[to].w - SIZES[from].w));
    setPrio(id);
    useWidgets.getState().place(id, { c, r: cur.r });
    useWidgets.getState().setSize(id, to);
  };
  // when the resize ends, everyone's new spot is kept
  const resizeEnd = () => cells && useWidgets.getState().placeAll(Object.fromEntries(cells));
  const sizeKeyOf = (id: WidgetId) => visible.find((v) => v.def.id === id)!.size;
  // where the stack sits: right side, centred (phones: under the clock)
  const [vp, setVp] = useState<{ w: number; h: number; edge: number } | null>(null);
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight, edge: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--edge")) || 40 });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const stackBox = useMemo(() => {
    if (!vp || !stack.length) return null;
    const phone = vp.w < 640;
    const width = STACK_W + (stack.length > 1 ? 18 : 0);
    if (phone) return { left: (vp.w - STACK_W) / 2, top: Math.round(vp.h * 0.4), width: STACK_W, height: STACK_H + 18 };
    return { left: vp.w - vp.edge - width, top: Math.round((vp.h - STACK_H) / 2) - 8, width, height: STACK_H };
  }, [vp, stack.length]);
  const homeBoxes = useMemo(() => (stackBox ? [stackBox] : null), [stackBox]);
  useHomeFit(homeBoxes, home);

  /** The layout if `id` landed on `to`: it takes that cell, the rest make room. */
  const arrange = (id: WidgetId, to: Cell) =>
    layout(
      [
        { id, size: SIZES[sizeKeyOf(id)], want: to },
        ...visible.filter((v) => v.def.id !== id).map((v) => ({ id: v.def.id, size: SIZES[v.size], want: cells?.get(v.def.id) ?? null })),
      ],
      grid!,
    );
  // while dragging, the others already move out of the way
  const live = useMemo(() => (drag && grid && cells ? arrange(drag.id, drag.to) : cells), [drag, grid, cells]); // eslint-disable-line react-hooks/exhaustive-deps

  // edit mode ends with Esc (as well as 完成 or a tap on empty space)
  useEffect(() => {
    if (!editing) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && !drag && useWidgets.getState().setEditing(false);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [editing, drag]);
  useEffect(() => {
    document.documentElement.dataset.widgetEdit = String(editing);
  }, [editing]);

  const target = (e: DragMoveEvent | DragEndEvent) => {
    const r = e.active.rect.current.translated;
    return r && grid ? snap(r.left, r.top, SIZES[sizeKeyOf(e.active.id as WidgetId)], grid) : null;
  };
  const onDragMove = (e: DragMoveEvent) => {
    const to = target(e);
    if (to && (drag?.to.c !== to.c || drag?.to.r !== to.r)) setDrag({ id: e.active.id as WidgetId, to });
  };
  const onDragEnd = (e: DragEndEvent) => {
    const to = target(e);
    const r = e.active.rect.current.translated;
    setDrag(null);
    if (!to || !grid || !cells || !r) return;
    const id = e.active.id as WidgetId;
    const next = arrange(id, to);
    const box = boxOf(next.get(id)!, SIZES[sizeKeyOf(id)], grid);
    // one commit: new cells + where it was let go, so there's never a frame back in the old cell
    const n = (settle?.n ?? 0) + 1;
    setSettle({ id, dx: r.left - box.left, dy: r.top - box.top, n });
    window.setTimeout(() => setSettle((s) => (s?.n === n ? null : s)), 520);
    useWidgets.getState().placeAll(Object.fromEntries(next));
  };

  if (!grid || !cells || !live) return null;
  const dragged = drag ? visible.find((v) => v.def.id === drag.id) : null;
  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setDrag({ id: e.active.id as WidgetId, to: cells.get(e.active.id as WidgetId)! })}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDrag(null)}
      accessibility={accessibility}
      autoScroll={false}
    >
      <div className="nook-widgets pointer-events-none absolute inset-0" data-editing={editing || undefined}>
        {/* edit mode: the room dims a little and a tap on empty space finishes */}
        {editing && <div className="nook-widget-scrim pointer-events-auto absolute inset-0" onPointerDown={() => useWidgets.getState().setEditing(false)} aria-hidden />}
        {drag && <GridGuide grid={grid} landing={dragged ? boxOf(drag.to, SIZES[dragged.size], grid) : null} />}
        {visible.map((v, i) => (
          <Widget
            key={v.def.id}
            def={v.def}
            size={v.size}
            opts={allOpts[v.def.id] ?? {}}
            index={i}
            editing={editing}
            // the dragged one stays anchored to its old cell (the pointer moves it); the rest show the live arrangement
            box={boxOf((drag?.id === v.def.id ? cells : live).get(v.def.id)!, SIZES[v.size], grid)}
            settle={settle?.id === v.def.id ? settle : null}
            onMenu={(x, y) => setMenu({ id: v.def.id, x, y })}
            onResize={(to) => resize(v.def.id, to)}
            onResizeEnd={resizeEnd}
          />
        ))}
        {stackBox && (
          <WidgetStack
            items={stack}
            editing={editing}
            style={{ left: stackBox.left, top: stackBox.top }}
            onMenu={(id, x, y) => setMenu({ id, x, y })}
            onRemove={removeWidget}
          />
        )}
        {editing && (
          <>
            <Toolbar label="編輯小工具" className="nook-widget-done pointer-events-auto absolute top-[calc(var(--edge)-8px)] left-1/2 -translate-x-1/2 max-sm:top-3">
              <ToolbarItem label="完成" showLabel emphasis onClick={() => useWidgets.getState().setEditing(false)} />
            </Toolbar>
            <WidgetGallery />
          </>
        )}
        <WidgetMenu menu={menu} onClose={() => setMenu(null)} />
      </div>
    </DndContext>
  );
}

/** Right-click on a widget (iOS "Edit Widget"): size, where it shows, its own options, remove. */
function WidgetMenu({ menu, onClose }: { menu: { id: WidgetId; x: number; y: number } | null; onClose: () => void }) {
  const sizes = useWidgets((s) => s.size);
  const show = useWidgets((s) => s.show);
  const opts = useWidgets((s) => s.opts);
  const def = menu ? WIDGETS.find((w) => w.id === menu.id)! : null;
  return (
    <DropdownMenu open={!!menu} onOpenChange={(o) => !o && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="pointer-events-none fixed size-px" style={menu ? { left: menu.x, top: menu.y } : { left: -10, top: -10 }} aria-hidden />
      </DropdownMenuTrigger>
      {def && (
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuLabel>{def.name}</DropdownMenuLabel>
          {def.sizes.length > 1 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <span className="flex-1">大小</span>
                <span className="pl-3 text-xs text-muted-foreground">{SIZES[sizeOf(def, sizes[def.id])].label}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={sizeOf(def, sizes[def.id])} onValueChange={(v) => useWidgets.getState().setSize(def.id, v as SizeKey)}>
                  {def.sizes.map((s) => (
                    <DropdownMenuRadioItem key={s} value={s}>
                      {SIZES[s].label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <span className="flex-1">顯示在</span>
              <span className="pl-3 text-xs text-muted-foreground">{show[def.id] === "always" ? "每個模式" : "時鐘"}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={show[def.id] === "always" ? "always" : "home"} onValueChange={(v) => useWidgets.getState().setShow(def.id, v as WidgetShow)}>
                <DropdownMenuRadioItem value="home">只在時鐘</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="always">每個模式</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {def.options?.map((o) => (
            <DropdownMenuSub key={o.key}>
              <DropdownMenuSubTrigger>
                <span className="flex-1">{o.label}</span>
                <span className="pl-3 text-xs text-muted-foreground">{o.choices.find((c) => c.value === optOf(def, opts[def.id], o.key))?.label}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={optOf(def, opts[def.id], o.key)} onValueChange={(v) => useWidgets.getState().setOpt(def.id, o.key, v)}>
                  {o.choices.map((c) => (
                    <DropdownMenuRadioItem key={c.value} value={c.value}>
                      {c.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => useWidgets.getState().setEditing(true)}>編輯小工具…</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => removeWidget(def.id)}>移除「{def.name}」</DropdownMenuItem>
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  );
}

/**
 * The bottom-right corner, like a window's: drag it and the widget snaps to the
 * nearest size it comes in (small 1×1, medium 2×1, large 2×2). Shown on hover
 * and in edit mode; the right-click menu does the same from the keyboard.
 */
function ResizeCorner({ def, size, node, onResize, onEnd }: { def: WidgetDef; size: SizeKey; node: React.RefObject<HTMLDivElement | null>; onResize: (to: SizeKey) => void; onEnd: () => void }) {
  const start = useRef<{ left: number; top: number; id: number } | null>(null);
  const pick = (x: number, y: number) => {
    const s = start.current!;
    const w = Math.max(1, Math.round((x - s.left + GAP) / STEP));
    const h = Math.max(1, Math.round((y - s.top + GAP) / STEP));
    return def.sizes.slice().sort((a, b) => Math.abs(SIZES[a].w - w) + Math.abs(SIZES[a].h - h) - (Math.abs(SIZES[b].w - w) + Math.abs(SIZES[b].h - h)))[0];
  };
  return (
    <span
      aria-hidden
      title="拖曳改大小"
      className="nook-widget-resize absolute right-1 bottom-1 z-20 size-6 cursor-nwse-resize touch-none"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        const r = node.current!.getBoundingClientRect();
        start.current = { left: r.left, top: r.top, id: e.pointerId };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        document.documentElement.dataset.widgetResizing = "true";
      }}
      onPointerMove={(e) => {
        if (start.current?.id !== e.pointerId) return;
        const to = pick(e.clientX, e.clientY);
        if (to !== size) onResize(to);
      }}
      onPointerUp={(e) => {
        if (start.current?.id !== e.pointerId) return;
        start.current = null;
        delete document.documentElement.dataset.widgetResizing;
        onEnd();
      }}
      onPointerCancel={() => {
        start.current = null;
        delete document.documentElement.dataset.widgetResizing;
      }}
    >
      {/* an arc that follows the card's rounded corner */}
      <svg viewBox="0 0 24 24" className="size-full text-foreground/60" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
        <path d="M20 9 A 11 11 0 0 1 9 20" />
      </svg>
    </span>
  );
}

/** The grid while dragging or editing: faint cells, and where a dragged widget will land. */
function GridGuide({ grid, landing }: { grid: Grid; landing: Box | null }) {
  const cells: Box[] = [];
  for (let c = 0; c < grid.cols; c++) for (let r = 0; r < grid.rows; r++) cells.push(boxOf({ c, r }, { w: 1, h: 1 }, grid));
  return (
    <div className="nook-gridguide pointer-events-none absolute inset-0" aria-hidden>
      {cells.map((b, i) => (
        <span key={i} className="absolute rounded-[28px] border border-white/[.07] bg-white/[.03]" style={b} />
      ))}
      {landing && <span className="nook-landing absolute rounded-[28px] bg-white/12 ring-1 ring-white/30" style={landing} />}
    </div>
  );
}

const LONG_PRESS = 550;

function Widget({
  def,
  size,
  opts,
  index,
  editing,
  box,
  settle,
  onMenu,
  onResize,
  onResizeEnd,
}: {
  def: WidgetDef;
  size: SizeKey;
  opts: WidgetOpts;
  index: number;
  editing: boolean;
  box: Box;
  settle: { dx: number; dy: number; n: number } | null;
  onMenu: (x: number, y: number) => void;
  onResize: (to: SizeKey) => void;
  onResizeEnd: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id: def.id });
  const node = useRef<HTMLDivElement | null>(null);
  const press = useRef<{ t: number; x: number; y: number } | null>(null);

  // dropped: start where it was let go (still lifted) and spring into the cell
  useLayoutEffect(() => {
    const el = node.current;
    if (!el || !settle || REDUCED()) return;
    el.animate(
      [
        { translate: `${settle.dx}px ${settle.dy}px`, scale: "1.05" },
        { translate: "0 0", scale: "1" },
      ],
      { duration: 480, easing: SPRING },
    );
  }, [settle?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // a long press (mouse or finger) enters edit mode, like a home screen
  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.t);
    press.current = null;
  };
  useEffect(() => cancelPress, []);
  useEffect(() => {
    if (isDragging) cancelPress();
  }, [isDragging]);

  return (
    <Card
      ref={(el: HTMLDivElement | null) => {
        node.current = el;
        setNodeRef(el);
      }}
      data-widget={def.id}
      data-size={size}
      data-dragging={isDragging || undefined}
      data-settling={settle ? true : undefined}
      onPointerDown={(e: React.PointerEvent) => {
        const onButton = !!(e.target as HTMLElement).closest("button:not([data-grip]), [role=checkbox]");
        // in edit mode the whole card is a handle; otherwise its own buttons still work
        if (editing || !onButton) listeners?.onPointerDown?.(e);
        if (!editing && !onButton && e.button === 0) {
          const t = window.setTimeout(() => {
            press.current = null;
            useWidgets.getState().setEditing(true);
            navigator.vibrate?.(10);
          }, LONG_PRESS);
          press.current = { t, x: e.clientX, y: e.clientY };
        }
      }}
      onPointerMove={(e: React.PointerEvent) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) cancelPress();
      }}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e: React.MouseEvent) => {
        e.preventDefault();
        cancelPress();
        onMenu(e.clientX, e.clientY);
      }}
      style={{ ...box, transform: CSS.Translate.toString(transform), "--jiggle-delay": `${(index % 3) * -90}ms` } as React.CSSProperties}
      className={cn(
        "nook-widget group pointer-events-auto absolute touch-none rounded-[28px] border-border bg-background/80 p-0 shadow-md backdrop-blur-xl select-none",
        isDragging ? "z-20 cursor-grabbing" : editing ? "cursor-grab" : "cursor-default",
      )}
    >
      {/* keyboard handle: invisible until focused (iOS has no visible grip) */}
      <IconButton
        ref={setActivatorNodeRef}
        data-grip
        {...attributes}
        {...listeners}
        label={`移動「${def.name}」`}
        icon={<GripHorizontal />}
        className="absolute top-1 left-1/2 z-10 h-5 w-10 -translate-x-1/2 rounded-full opacity-0 focus-visible:opacity-100 [&_svg]:size-4"
      />
      {editing && (
        <IconButton
          label={`移除「${def.name}」`}
          icon={<Minus />}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => removeWidget(def.id)}
          // centred on the corner's curve (28px radius → 45° point ≈ 8px in), opaque, like iOS
          className="nook-widget-remove absolute -top-[3px] -left-[3px] z-20 grid size-[22px] place-items-center rounded-full bg-[#48484a] p-0 text-white shadow-[0_1px_4px_rgb(0_0_0/0.5)] hover:bg-[#5a5a5e] hover:text-white [&_svg]:size-3 [&_svg]:stroke-[3]"
        />
      )}
      {def.sizes.length > 1 && <ResizeCorner def={def} size={size} node={node} onResize={onResize} onEnd={onResizeEnd} />}
      {/* a new size cross-fades in (the box itself glides to its new size) */}
      <div key={size} className={cn("nook-widget-body h-full overflow-hidden rounded-[inherit] p-4", editing && "pointer-events-none")}>
        <def.Body size={size} opts={opts} />
      </div>
    </Card>
  );
}
