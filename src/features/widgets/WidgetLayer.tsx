"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useSensor, useSensors, type DragEndEvent, type DragMoveEvent, type KeyboardCoordinateGetter } from "@dnd-kit/core";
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
import { isDefaultBoard, typeOf, useWidgets, type Page, type SizeKey, type WidgetKey, type WidgetOpts } from "./store";
import { SIZES, WIDGETS, optOf, sizeOf, type WidgetDef } from "./widgets";
import { optionsOf, type Look, type WT } from "./parts";
import { useGridInfo } from "./fit";
import { GAP, STEP, boxOf, cellsUnder, gridFor, layout, snap, span, stepOf, taller, type Cell, type Grid } from "./grid";
import { WidgetGallery } from "./WidgetGallery";
import { useCoveredWidgets } from "./useCovered";
import { useTranslations } from "next-intl";

const nameOf = (t: WT, key: string | number) => {
  const def = WIDGETS.find((w) => w.id === typeOf(String(key)));
  return def ? t(`defs.${def.id}.name`) : t("layer.widget");
};

/** Screen-reader text for moving with the keyboard (dnd-kit's defaults are English). */
const accessibilityFor = (t: WT) => ({
  screenReaderInstructions: {
    draggable: t("layer.keyboard"),
  },
  announcements: {
    onDragStart: ({ active }: { active: { id: string | number } }) => t("layer.pickUp", { name: nameOf(t, active.id) }),
    onDragOver: () => undefined,
    onDragMove: () => undefined,
    onDragEnd: ({ active }: { active: { id: string | number } }) => t("layer.dropped", { name: nameOf(t, active.id) }),
    onDragCancel: ({ active }: { active: { id: string | number } }) => t("layer.cancelMove", { name: nameOf(t, active.id) }),
  },
});

let keyStep = STEP;
/** the keyboard sensor lives outside React: it reads the current cell step from here */
const setKeyStep = (v: number) => {
  keyStep = v;
};
const KEY_DIRS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** Arrow keys move a whole cell, like rearranging a home screen. */
const byCell: KeyboardCoordinateGetter = (e, { currentCoordinates: p }) => {
  const d = KEY_DIRS[e.code];
  if (!d) return undefined;
  e.preventDefault();
  return { x: p.x + d[0] * keyStep, y: p.y + d[1] * keyStep };
};

/**
 * 時鐘 / 專注 / 氛圍 keep their middle for the clock, the timer or the corner
 * time: measure what's actually on screen (face, date, style bar, controls) and
 * reserve every cell it touches. Widgets only get the rest. 主畫面 reserves nothing.
 */
/** the last measurement per page (and window): coming back to a page uses it at once */
const reservedCache = new Map<string, string[]>();
const gridKey = (page: Page, g: Grid) => `${page}:${g.cols}x${g.rows}@${g.cell},${g.x0},${g.y0}`;

/** "知道了" on the doesn't-fit bar: remembered per page, kind of screen and set of widgets */
const OK_KEY = "nook.widgets.hidden-ok";
const okListeners = new Set<() => void>();
const okList = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(OK_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};
function okHidden(sig: string) {
  try {
    localStorage.setItem(OK_KEY, JSON.stringify([...okList().filter((x) => !x.startsWith(sig.split(":").slice(0, 2).join(":") + ":")), sig].slice(-20)));
  } catch {}
  okListeners.forEach((f) => f());
}
const subscribeOk = (f: () => void) => {
  okListeners.add(f);
  return () => void okListeners.delete(f);
};

/** how much the clock is shrunk to leave a column free on each side (1 = full size) */
const FIT_MIN = 0.62;
function setStageFit(fit: number) {
  const root = document.documentElement;
  if (fit >= 0.999) root.style.removeProperty("--stage-fit");
  else root.style.setProperty("--stage-fit", fit.toFixed(3));
}

/** Where a box would be with the stage back in place: undoes the stage's own step aside (its
 *  translate and scale, about the screen's centre), as it is right now, mid-transition included. */
function unmove(r: DOMRect, stage: HTMLElement | null): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
  const cs = stage ? getComputedStyle(stage) : null;
  const [tx = 0, ty = 0] = cs && cs.translate !== "none" ? cs.translate.split(" ").map((v) => parseFloat(v) || 0) : [];
  const k = cs && cs.scale !== "none" ? parseFloat(cs.scale) || 1 : 1;
  if (!tx && !ty && k === 1) return r;
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  const x = (v: number) => cx + (v - tx - cx) / k;
  const y = (v: number) => cy + (v - ty - cy) / k;
  const left = x(r.left);
  const right = x(r.right);
  const top = y(r.top);
  const bottom = y(r.bottom);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function useReserved(page: Page, grid: Grid | null, hasWidgets: boolean): string[] {
  const [state, setState] = useState<{ key: string; keys: string[] }>({
    key: "",
    keys: [],
  });
  const key = grid ? gridKey(page, grid) : "";
  useEffect(() => {
    if (!grid || page === "desk") return;
    let last = (reservedCache.get(key) ?? []).join("|");
    const measure = () => {
      // with a panel open the stage is moved aside: the cells it covers are not where it will be back,
      // so keep the last ones, but still size the clock (a panel opened during the entrance, before
      // any measure, left it unsized: at 768 px it ran off the right edge)
      const aside = document.documentElement.dataset.panel === "open";
      // mid-swap (switching pages) the old page and the new one are both on screen, sliding
      const stage = document.querySelector<HTMLElement>(".nook-stage");
      if (stage?.getAnimations({ subtree: true }).some((a) => a.playState === "running" && "animationName" in a && /nook-(swap|enter|panel)/.test(String((a as CSSAnimation).animationName)))) return;
      const vw = window.innerWidth;
      const els = [
        ...document.querySelectorAll<HTMLElement | SVGElement>(".nook-stage [role=timer], .nook-stage svg[role=img], .nook-stage [role=toolbar], .nook-stage p, .nook-stage [data-reserve]"),
      ];
      let rect: {
        left: number;
        top: number;
        right: number;
        bottom: number;
      } | null = null;
      const range = document.createRange();
      for (const el of els) {
        // text blocks are often full width (a centred <p>): measure the text itself, not the box
        const textual = !(el instanceof SVGElement) && el.getAttribute("role") !== "toolbar";
        if (textual) range.selectNodeContents(el);
        const r = unmove(textual ? range.getBoundingClientRect() : el.getBoundingClientRect(), stage);
        // skip only full-screen wrappers (wide AND tall); a phone's wide style bar still counts
        if (r.width === 0 || r.height === 0 || r.right <= 0 || r.left >= vw || (r.width > vw * 0.95 && r.height > window.innerHeight * 0.5)) continue;
        rect = rect
          ? {
              left: Math.min(rect.left, r.left),
              top: Math.min(rect.top, r.top),
              right: Math.max(rect.right, r.right),
              bottom: Math.max(rect.bottom, r.bottom),
            }
          : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
      // a page with widgets keeps a column free on each side of the clock: at some window sizes
      // (1060×680, 1100×720) the clock grew wider than the middle columns and took every cell,
      // so the widgets vanished; shrink it to fit instead (measured as if unscaled, about the centre)
      if (rect && grid.cols >= 3 && (page === "home" || page === "focus")) {
        const prev = parseFloat(document.documentElement.style.getPropertyValue("--stage-fit")) || 1;
        const cx = vw / 2;
        const cy = window.innerHeight / 2;
        const un = (v: number, c: number) => c + (v - c) / prev;
        const natural = { left: un(rect.left, cx), right: un(rect.right, cx), top: un(rect.top, cy), bottom: un(rect.bottom, cy) };
        const room = (grid.cols - 2) * stepOf(grid) - GAP - 2 * 12;
        const fit = hasWidgets ? Math.max(FIT_MIN, Math.min(1, room / (natural.right - natural.left))) : 1;
        if (Math.abs(fit - prev) > 0.005) setStageFit(fit);
        const at = (v: number, c: number) => c + (v - c) * fit;
        rect = { left: at(natural.left, cx), right: at(natural.right, cx), top: at(natural.top, cy), bottom: at(natural.bottom, cy) };
      } else if (page !== "home" && page !== "focus") setStageFit(1);
      if (aside) return;
      const next = rect ? cellsUnder(rect, grid, 12) : [];
      const k = next.join("|");
      if (k !== last || !reservedCache.has(key)) {
        last = k;
        reservedCache.set(key, next);
        setState({ key, keys: next });
      }
    };
    const t0 = window.setTimeout(measure, 0);
    const t1 = window.setTimeout(measure, 400);
    const id = window.setInterval(measure, 800);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearInterval(id);
    };
  }, [page, grid, key, hasWidgets]);
  if (page === "desk") return [];
  return state.key === key ? state.keys : (reservedCache.get(key) ?? []);
}

function useGrid(): Grid | null {
  const [g, setG] = useState<Grid | null>(null);
  useEffect(() => {
    const on = () => {
      const css = getComputedStyle(document.documentElement);
      const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
      setG(gridFor(window.innerWidth, window.innerHeight, px("--edge") || 40, window.innerWidth < 640, { top: px("--safe-top"), bottom: px("--safe-bottom") }));
    };
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return g;
}

type Box = { left: number; top: number; width: number; height: number };
const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* iOS-ish curves: a drop springs with a little overshoot; removal shrinks away quickly */
const SPRING = "cubic-bezier(.34,1.32,.5,1)";

/** A size wider than the grid (a phone) steps down to the largest that fits. */
function fitSize(def: WidgetDef, size: SizeKey, cols: number): SizeKey {
  if (SIZES[size].w <= cols) return size;
  const ok = def.sizes.filter((k) => SIZES[k].w <= cols);
  return ok.length ? ok.sort((a, b) => SIZES[b].w * SIZES[b].h - SIZES[a].w * SIZES[a].h)[0] : size;
}

/** Shrink a widget away before it's removed (iOS: it pops out). */
function removeWidget(id: WidgetKey) {
  const el = document.querySelector<HTMLElement>(`[data-key="${id}"]`);
  const done = () => useWidgets.getState().remove(useRoomPrefs.getState().mode, id);
  if (!el || REDUCED()) return done();
  el.animate(
    [
      { scale: "1", opacity: 1 },
      { scale: "0.4", opacity: 0 },
    ],
    { duration: 220, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
  ).finished.then(done, done);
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
  const t = useTranslations("widgets");
  // each mode is a page of widgets; its big clock / timer is a widget like the rest
  const page = useRoomPrefs((s) => s.mode) as Page;
  const board = useWidgets((s) => s.boards[page]);
  const allOpts = useWidgets((s) => s.opts);
  const editing = useWidgets((s) => s.editing);
  const base = useGrid();
  useCoveredWidgets();
  const pos = board.pos;
  const [drag, setDrag] = useState<{ id: WidgetKey; to: Cell } | null>(null);
  // the widget just dropped: where it was let go, relative to its new cell, so it springs in from there
  const [settle, setSettle] = useState<{
    id: WidgetKey;
    dx: number;
    dy: number;
    n: number;
  } | null>(null);
  const [menu, setMenu] = useState<{
    id: WidgetKey;
    x: number;
    y: number;
  } | null>(null);
  // iOS: on the home screen a widget only lifts after a long press (a tap opens it, a swipe scrolls);
  // in edit mode (jiggling) it moves the moment you drag
  // The sensor objects stay the same (swapping them mid-drag would drop the widget when a long press
  // turns on edit mode); only what the next press needs changes.
  const [pointerOpts] = useState<{ activationConstraint: { distance: number } | { delay: number; tolerance: number } }>(() => ({ activationConstraint: { delay: LONG_PRESS, tolerance: 8 } }));
  useEffect(() => {
    pointerOpts.activationConstraint = editing ? { distance: 4 } : { delay: LONG_PRESS, tolerance: 8 };
  }, [editing, pointerOpts]);
  // A widget lifted by a long press must follow the finger, but the press began as one that may scroll the page
  // (touch-pan-y), so the browser would take the first move down as a scroll and drop it. The listener is there
  // from the start: Safari ignores one added while the finger is already down.
  const lifted = useRef(false);
  useEffect(() => {
    const hold = (e: TouchEvent) => {
      if (lifted.current && e.cancelable) e.preventDefault();
    };
    window.addEventListener("touchmove", hold, { passive: false });
    return () => window.removeEventListener("touchmove", hold);
  }, []);
  const sensors = useSensors(useSensor(PointerSensor, pointerOpts), useSensor(KeyboardSensor, { coordinateGetter: byCell }));

  const wanted = useMemo(
    () =>
      board.ids.flatMap((key) => {
        const def = WIDGETS.find((w) => w.id === typeOf(key));
        return def
          ? [
              {
                key,
                def,
                size: fitSize(def, sizeOf(def, board.size[key]), base?.cols ?? 99),
              },
            ]
          : [];
      }),
    [board, base],
  );
  // the clock / timer's cells are off-limits; the widget you last resized keeps its spot
  const reserved = useReserved(page, base, wanted.length > 0);
  const [prio, setPrio] = useState<WidgetKey | null>(null);
  // a widget with no room at its size beside the clock steps down (中 → 小) until it fits,
  // the way StandBy shows a smaller face; only one that fits at no size is left out
  // 主畫面 never hides or shrinks anything: it grows rows and scrolls instead
  const { visible, cells, grid } = useMemo(() => {
    if (!base) return { visible: wanted, cells: null, grid: null };
    if (page === "desk") {
      const fit = (g: Grid) =>
        layout(
          wanted.map((v) => ({ id: v.key, size: SIZES[v.size], want: pos[v.key] ?? null })),
          g,
          [],
        );
      // no clock here: new widgets fill like a home screen, left to right, top down
      const home: Grid = { ...base, flow: "row" };
      let g = home;
      let placed = fit(g);
      for (let rows = base.rows + 1; placed.size < wanted.length && rows <= base.rows + 60; rows++) placed = fit((g = taller(home, rows)));
      return { visible: wanted, cells: placed, grid: g };
    }
    const grid = base;
    const cur = wanted.map((v) => ({ ...v }));
    const smaller = (v: (typeof cur)[number]) =>
      [...v.def.sizes].filter((k) => SIZES[k].w * SIZES[k].h < SIZES[v.size].w * SIZES[v.size].h).sort((a, b) => SIZES[b].w * SIZES[b].h - SIZES[a].w * SIZES[a].h)[0];
    for (;;) {
      const ordered = [...cur.filter((v) => v.key === prio), ...cur.filter((v) => v.key !== prio)];
      const placed = layout(
        ordered.map((v) => ({
          id: v.key,
          size: SIZES[v.size],
          want: pos[v.key] ?? null,
        })),
        grid,
        reserved,
      );
      const miss = cur.find((v) => !placed.has(v.key) && smaller(v));
      if (!miss) return { visible: cur, cells: placed, grid };
      miss.size = smaller(miss)!;
    }
  }, [wanted, pos, base, prio, reserved, page]);
  const scrolls = !!grid && !!base && grid.rows > base.rows;
  const scroller = useRef<HTMLDivElement | null>(null);
  const scrollY = () => scroller.current?.scrollTop ?? 0;
  const clipTop = Math.max(0, (grid?.top ?? 0) - 12);
  // the fades need how far it's scrolled and how much is left below; set once it's laid out
  useLayoutEffect(() => {
    if (scrolls && scroller.current) setScrollVars(scroller.current);
  }, [scrolls, grid]);
  // widgets with no room at any size aren't shown — never on top of the clock
  const shown = useMemo(() => visible.filter((v) => cells?.has(v.key)), [visible, cells]);
  // and those: listed in edit mode, so they can always be moved or removed
  const hidden = useMemo(() => (cells ? visible.filter((v) => !cells.has(v.key)) : []), [visible, cells]);
  const hiddenSig = `${page}:${grid && grid.cols <= 2 ? "phone" : "wide"}:${hidden
    .map((v) => v.key)
    .sort()
    .join(",")}`;
  const hiddenOk = useSyncExternalStore(
    subscribeOk,
    () => okList().includes(hiddenSig),
    () => false,
  );
  useEffect(() => setKeyStep(grid ? stepOf(grid) : STEP), [grid]);
  // the gallery asks whether a size has room here
  useEffect(() => useGridInfo.getState().set(grid, reserved), [grid, reserved]);
  // tell CSS this page has widgets: the clock then stays put when a panel opens
  useEffect(() => {
    const root = document.documentElement;
    if (board.ids.length && page !== "desk") root.dataset.pageWidgets = "true";
    else delete root.dataset.pageWidgets;
  }, [board.ids.length, page]);
  const sizeKeyOf = (id: WidgetKey) => visible.find((v) => v.key === id)!.size;

  /** Drag the corner: switch to another size, keeping the top-left corner where it is. */
  const resize = (id: WidgetKey, to: SizeKey) => {
    const cur = cells?.get(id);
    const from = sizeKeyOf(id);
    if (!cur || to === from) return;
    const c = Math.max(0, cur.c - (SIZES[to].w - SIZES[from].w));
    setPrio(id);
    useWidgets.getState().place(page, id, { c, r: cur.r });
    useWidgets.getState().setSize(page, id, to);
  };
  // when the resize ends, everyone's new spot is kept
  const resizeEnd = () => cells && useWidgets.getState().placeAll(page, Object.fromEntries(cells));

  /** The layout if `id` landed on `to`: it takes that cell, the rest make room. */
  const arrange = (id: WidgetKey, to: Cell) =>
    layout(
      [
        { id, size: SIZES[sizeKeyOf(id)], want: to },
        ...shown
          .filter((v) => v.key !== id)
          .map((v) => ({
            id: v.key,
            size: SIZES[v.size],
            want: cells?.get(v.key) ?? null,
          })),
      ],
      grid!,
      reserved,
    );
  // while dragging, the others already move out of the way
  const live = useMemo(() => (drag && grid && cells ? arrange(drag.id, drag.to) : cells), [drag, grid, cells]); // eslint-disable-line react-hooks/exhaustive-deps

  // edit mode ends with Esc (as well as 完成 or a tap on empty space)
  useEffect(() => {
    if (!editing) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && !e.isComposing && !drag && useWidgets.getState().setEditing(false);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [editing, drag]);
  useEffect(() => {
    document.documentElement.dataset.widgetEdit = String(editing);
  }, [editing]);

  const target = (e: DragMoveEvent | DragEndEvent) => {
    const r = e.active.rect.current.translated;
    return r && grid ? snap(r.left, r.top + scrollY(), SIZES[sizeKeyOf(e.active.id as WidgetKey)], grid) : null;
  };
  const onDragMove = (e: DragMoveEvent) => {
    const to = target(e);
    if (to && (drag?.to.c !== to.c || drag?.to.r !== to.r)) setDrag({ id: e.active.id as WidgetKey, to });
  };
  const onDragEnd = (e: DragEndEvent) => {
    const to = target(e);
    const r = e.active.rect.current.translated;
    setDrag(null);
    if (!to || !grid || !cells || !r) return;
    const id = e.active.id as WidgetKey;
    const next = arrange(id, to);
    const box = boxOf(next.get(id)!, SIZES[sizeKeyOf(id)], grid);
    // one commit: new cells + where it was let go, so there's never a frame back in the old cell
    const n = (settle?.n ?? 0) + 1;
    setSettle({ id, dx: r.left - box.left, dy: r.top + scrollY() - box.top, n });
    window.setTimeout(() => setSettle((s) => (s?.n === n ? null : s)), 520);
    useWidgets.getState().placeAll(page, Object.fromEntries(next));
  };

  if (!grid || !cells || !live) return null;
  const dragged = drag ? shown.find((v) => v.key === drag.id) : null;
  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => {
        lifted.current = true;
        // a long press picked it up: the page goes into edit mode (and keeps it after you let go)
        if (!useWidgets.getState().editing) {
          useWidgets.getState().setEditing(true);
          navigator.vibrate?.(10);
        }
        setDrag({
          id: e.active.id as WidgetKey,
          to: cells.get(e.active.id as WidgetKey)!,
        });
      }}
      onDragMove={onDragMove}
      onDragEnd={(e) => {
        lifted.current = false;
        onDragEnd(e);
      }}
      onDragCancel={() => {
        lifted.current = false;
        setDrag(null);
      }}
      accessibility={accessibilityFor(t)}
      // a page that scrolls scrolls along when you hold a widget near its top or bottom (iOS)
      autoScroll={scrolls ? { threshold: { x: 0, y: 0.15 }, acceleration: 6 } : false}
    >
      <div
        ref={scroller}
        className={cn("nook-widgets absolute inset-0", scrolls ? "nook-widgets-scroll pointer-events-auto overflow-y-auto overscroll-contain" : "pointer-events-none")}
        // scrolling, the whole window scrolls (nothing you drag is ever cut off); cards fade out
        // near the top bar and the dock, which sit above this layer
        style={scrolls ? ({ "--clip-top": `${clipTop}px`, "--clip-bot": `calc(100dvh - ${CLIP_BOTTOM}px - var(--safe-bottom))` } as React.CSSProperties) : undefined}
        // the cards fade near the edges (CSS reads how far it's scrolled)
        onScroll={(e) => setScrollVars(e.currentTarget)}
        data-editing={editing || undefined}
        data-cell={grid.cell}
        data-x0={grid.x0}
        data-y0={grid.y0}
        data-reserved={reserved.join(" ")}
        data-cols={grid.cols}
        data-rows={grid.rows}
      >
        {/* edit mode: the room dims a little and a tap on empty space finishes */}
        {editing && <div className="nook-widget-scrim pointer-events-auto fixed inset-0" onPointerDown={() => useWidgets.getState().setEditing(false)} aria-hidden />}
        {/* the page itself (as tall as its rows when it scrolls) */}
        {/* clipped to its own height: a dragged card mustn't make the page taller (auto-scroll would run away) */}
        <div
          className={cn("pointer-events-none relative", scrolls && "overflow-clip")}
          style={scrolls ? { height: `calc(${grid.y0 + span(grid.rows, grid) + CLIP_BOTTOM + 24}px + var(--safe-bottom))` } : { height: "100%" }}
        >
          {drag && <GridGuide grid={grid} reserved={reserved} landing={dragged && live.get(drag.id) ? boxOf(live.get(drag.id)!, SIZES[dragged.size], grid) : null} />}
          {shown.map((v, i) => (
            <Widget
              key={v.key}
              def={v.def}
              size={v.size}
              wkey={v.key}
              opts={allOpts[v.key] ?? {}}
              index={i}
              editing={editing}
              // the dragged one stays anchored to its old cell (the pointer moves it); the rest show the live arrangement
              box={boxOf((drag?.id === v.key ? cells : live).get(v.key)!, SIZES[v.size], grid)}
              settle={settle?.id === v.key ? settle : null}
              onMenu={(x, y) => setMenu({ id: v.key, x, y })}
              onResize={(to) => resize(v.key, to)}
              onResizeEnd={resizeEnd}
            />
          ))}
        </div>
        {/* not editing: say so when some widgets don't fit here, instead of hiding them silently;
            知道了 quiets it on this device until a different set no longer fits (a phone's clock
            page has no room beside the clock: the bar must not stay there forever) */}
        {/* a new room's own layout that a small screen can't hold isn't the person's doing: no notice for it */}
        {!editing && hidden.length > 0 && !hiddenOk && !isDefaultBoard(page, board) && (
          <Toolbar
            label={t("layer.hiddenLabel")}
            className="nook-ui nook-widget-hidden pointer-events-auto fixed top-[calc(var(--bar-top)+2px)] left-1/2 -translate-x-1/2 max-sm:top-[calc(var(--bar-top)+104px)] max-sm:h-auto max-sm:w-[calc(100vw-32px)] max-sm:flex-wrap max-sm:justify-end max-sm:rounded-3xl max-sm:px-1.5 max-sm:py-1.5"
          >
            <span className="pl-3 text-xs whitespace-nowrap text-muted-foreground max-sm:basis-full max-sm:pt-1 max-sm:pb-0.5 max-sm:whitespace-normal">
              {hidden.length === 1 ? t("layer.hiddenOne", { name: t(`defs.${hidden[0].def.id}.name`) }) : t("layer.hiddenMany", { count: hidden.length })}
            </span>
            <ToolbarItem label={t("layer.moveHome")} showLabel onClick={() => hidden.forEach((v) => useWidgets.getState().move(page, "desk", v.key))} />
            <ToolbarItem label={t("layer.adjust")} showLabel onClick={() => useWidgets.getState().setEditing(true)} />
            <ToolbarItem label={t("layer.gotIt")} showLabel onClick={() => okHidden(hiddenSig)} />
          </Toolbar>
        )}
        {editing && (
          <>
            <Toolbar label={t("layer.editLabel")} className="nook-widget-done pointer-events-auto fixed top-[var(--bar-top)] left-1/2 -translate-x-1/2">
              <ToolbarItem label={t("layer.done")} showLabel emphasis onClick={() => useWidgets.getState().setEditing(false)} />
            </Toolbar>
            {hidden.length > 0 && (
              <Toolbar label={t("layer.hiddenLabel")} className="nook-widget-hidden pointer-events-auto fixed top-[calc(var(--bar-top)+52px)] left-1/2 -translate-x-1/2">
                <span className="px-3 text-sm whitespace-nowrap text-muted-foreground">
                  {t("layer.hiddenNamed", { names: hidden.map((v) => t("layer.quote", { name: t(`defs.${v.def.id}.name`) })).join(t("layer.joiner")) })}
                </span>
                {page !== "desk" && <ToolbarItem label={t("layer.moveHome")} showLabel onClick={() => hidden.forEach((v) => useWidgets.getState().move(page, "desk", v.key))} />}
                <ToolbarItem label={t("layer.remove")} showLabel onClick={() => hidden.forEach((v) => useWidgets.getState().remove(page, v.key))} />
              </Toolbar>
            )}
            <WidgetGallery />
          </>
        )}
        <WidgetMenu page={page} menu={menu} onClose={() => setMenu(null)} />
      </div>
    </DndContext>
  );
}

/** Right-click on a widget (iOS "Edit Widget"): size, where it shows, its own options, remove. */
function WidgetMenu({ page, menu, onClose }: { page: Page; menu: { id: WidgetKey; x: number; y: number } | null; onClose: () => void }) {
  const t = useTranslations("widgets");
  const sizes = useWidgets((s) => s.boards[page].size);
  const opts = useWidgets((s) => s.opts);
  // the last one shown stays while it fades out (no jump to a corner, no empty flash)
  const [last, setLast] = useState(menu);
  if (menu && menu !== last) setLast(menu);
  const shownMenu = menu ?? last;
  const def = shownMenu ? (WIDGETS.find((w) => w.id === typeOf(shownMenu.id)) ?? null) : null;
  const key = shownMenu?.id ?? "";
  return (
    <DropdownMenu open={!!menu} onOpenChange={(o) => !o && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="pointer-events-none fixed size-px" style={shownMenu ? { left: shownMenu.x, top: shownMenu.y } : { left: -10, top: -10 }} aria-hidden />
      </DropdownMenuTrigger>
      {def && (
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuLabel>{t(`defs.${def.id}.name`)}</DropdownMenuLabel>
          {def.sizes.length > 1 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <span className="flex-1">{t("layer.size")}</span>
                <span className="pl-3 text-xs text-muted-foreground">{t(`sizes.${sizeOf(def, sizes[key])}`)}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={sizeOf(def, sizes[key])} onValueChange={(v) => useWidgets.getState().setSize(page, key, v as SizeKey)}>
                  {def.sizes.map((s) => (
                    <DropdownMenuRadioItem key={s} value={s}>
                      {t(`sizes.${s}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {optionsOf(def).map((o) => (
            <DropdownMenuSub key={o.key}>
              <DropdownMenuSubTrigger>
                <span className="flex-1">{o.label(t)}</span>
                <span className="pl-3 text-xs text-muted-foreground">{o.choices.find((c) => c.value === optOf(def, opts[key], o.key))?.label(t) ?? optOf(def, opts[key], o.key)}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={optOf(def, opts[key], o.key)} onValueChange={(v) => (o.shared ? o.shared.set(v) : useWidgets.getState().setOpt(key, o.key, v))}>
                  {o.choices.map((c) => (
                    <DropdownMenuRadioItem key={c.value} value={c.value}>
                      {c.label(t)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => useWidgets.getState().setEditing(true)}>{t("layer.editWidgets")}</DropdownMenuItem>
          {page !== "desk" && <DropdownMenuItem onSelect={() => useWidgets.getState().move(page, "desk", key)}>{t("layer.moveHome")}</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => removeWidget(key)}>{t("layer.removeNamed", { name: t(`defs.${def.id}.name`) })}</DropdownMenuItem>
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
  const t = useTranslations("widgets");
  const start = useRef<{ left: number; top: number; id: number } | null>(null);
  const pick = (x: number, y: number) => {
    const s = start.current!;
    const w = Math.max(1, Math.round((x - s.left + GAP) / keyStep));
    const h = Math.max(1, Math.round((y - s.top + GAP) / keyStep));
    return def.sizes.slice().sort((a, b) => Math.abs(SIZES[a].w - w) + Math.abs(SIZES[a].h - h) - (Math.abs(SIZES[b].w - w) + Math.abs(SIZES[b].h - h)))[0];
  };
  return (
    <span
      aria-hidden
      title={t("layer.resize")}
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
function GridGuide({ grid, reserved, landing }: { grid: Grid; reserved: string[]; landing: Box | null }) {
  const cells: (Box & { off: boolean })[] = [];
  for (let c = 0; c < grid.cols; c++)
    for (let r = 0; r < grid.rows; r++)
      cells.push({
        ...boxOf({ c, r }, { w: 1, h: 1 }, grid),
        off: reserved.includes(`${c},${r}`),
      });
  return (
    <div className="nook-gridguide pointer-events-none absolute inset-0" style={{ "--bt": "0px" } as React.CSSProperties} aria-hidden>
      {/* free cells faint; the clock's cells not drawn at all (you can't drop there) */}
      {cells.map(({ off, ...b }, i) => (off ? null : <span key={i} className="absolute rounded-[28px] border border-white/[.08] bg-white/[.04]" style={b} />))}
      {landing && <span className="nook-landing absolute rounded-[28px] bg-white/12 ring-1 ring-white/30" style={landing} />}
    </div>
  );
}

/** how long to hold before a widget lifts (iOS ≈ 0.5 s) */
const LONG_PRESS = 450;
/** a press shorter than this that didn't move is a tap */
const TAP_MS = 350;
/** what a tap shouldn't count for: the widget's own controls */
const OWN_CONTROL = "button:not([data-grip]), a, input, textarea, select, [role=checkbox], [role=slider], [role=switch]";
/** How far a scrolling page is scrolled, and how much is left below (CSS fades the edges with these). */
function setScrollVars(el: HTMLElement) {
  el.style.setProperty("--sy", `${el.scrollTop}px`);
  el.style.setProperty("--rest", `${Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop)}px`);
}

/** a scrolling 主畫面 fades out this far above the window's bottom (the dock) */
const CLIP_BOTTOM = 84;

function Widget({
  wkey,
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
  wkey: WidgetKey;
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
  const t = useTranslations("widgets");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id: wkey });
  const look = (optOf(def, opts, "look") || "auto") as Look;
  const node = useRef<HTMLDivElement | null>(null);
  // a press that may become a tap (open it / its menu) or, held, a lift
  const press = useRef<{ at: number; x: number; y: number } | null>(null);
  const [pressing, setPressing] = useState(false);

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

  const cancelPress = () => {
    press.current = null;
    setPressing(false);
  };

  return (
    <Card
      ref={(el: HTMLDivElement | null) => {
        node.current = el;
        setNodeRef(el);
      }}
      data-widget={def.id}
      data-key={wkey}
      data-size={size}
      data-dragging={isDragging || undefined}
      data-settling={settle ? true : undefined}
      data-pressing={pressing || undefined}
      data-look={look}
      onPointerDown={(e: React.PointerEvent) => {
        const own = !!(e.target as HTMLElement).closest(OWN_CONTROL);
        // in edit mode the whole card is a handle; otherwise its own buttons still work
        if (editing || !own) listeners?.onPointerDown?.(e);
        if (e.button !== 0 || (own && !editing)) return;
        press.current = { at: Date.now(), x: e.clientX, y: e.clientY };
        // the card sinks a little while you hold it, then lifts (iOS)
        if (!editing) setPressing(true);
      }}
      onPointerMove={(e: React.PointerEvent) => {
        const p = press.current;
        // moved: a drag (edit mode starts one at 4 px) or a scroll, not a tap
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > (editing ? 4 : 8)) cancelPress();
      }}
      onPointerUp={(e: React.PointerEvent) => {
        const p = press.current;
        cancelPress();
        if (!p || isDragging || Date.now() - p.at > TAP_MS) return;
        // a tap: in edit mode its menu (iOS "Edit Widget"), otherwise it opens what it shows
        if (editing) onMenu(e.clientX, e.clientY);
        else def.open?.();
      }}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      onContextMenu={(e: React.MouseEvent) => {
        e.preventDefault();
        cancelPress();
        onMenu(e.clientX, e.clientY);
      }}
      style={
        {
          ...box,
          // where it sits on the page, for the fade at a scrolling page's edges
          "--bt": `${box.top}px`,
          transform: CSS.Translate.toString(transform),
          "--jiggle-delay": `${(index % 3) * -90}ms`,
          ...(def.tint ? { "--w-tint": def.tint } : {}),
        } as React.CSSProperties
      }
      className={cn(
        "nook-widget group pointer-events-auto absolute rounded-[28px] border-border bg-background/80 p-0 shadow-md backdrop-blur-xl select-none",
        // on a phone a swipe over a widget still scrolls the page, until it's being moved
        editing || isDragging ? "touch-none" : "touch-pan-y",
        isDragging ? "z-20 cursor-grabbing" : editing ? "cursor-grab" : def.open ? "cursor-pointer" : "cursor-default",
      )}
    >
      {/* keyboard handle: invisible until focused (iOS has no visible grip) */}
      <IconButton
        ref={setActivatorNodeRef}
        data-grip
        {...attributes}
        {...listeners}
        label={t("layer.moveNamed", { name: t(`defs.${def.id}.name`) })}
        icon={<GripHorizontal />}
        className="absolute top-1 left-1/2 z-10 h-5 w-10 -translate-x-1/2 rounded-full opacity-0 focus-visible:opacity-100 [&_svg]:size-4"
      />
      {editing && (
        <IconButton
          label={t("layer.removeNamed", { name: t(`defs.${def.id}.name`) })}
          icon={<Minus />}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => removeWidget(wkey)}
          // centred on the corner's curve (28px radius → 45° point ≈ 8px in), opaque, like iOS
          className="nook-widget-remove absolute -top-[3px] -left-[3px] z-20 grid size-[22px] place-items-center rounded-full [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2.5 [@media(pointer:coarse)]:after:content-[''] bg-[#48484a] p-0 text-white shadow-[0_1px_4px_rgb(0_0_0/0.5)] hover:bg-[#5a5a5e] hover:text-white [&_svg]:size-3 [&_svg]:stroke-[3]"
        />
      )}
      {def.sizes.length > 1 && <ResizeCorner def={def} size={size} node={node} onResize={onResize} onEnd={onResizeEnd} />}
      {/* a new size cross-fades in (the box itself glides to its new size) */}
      <div key={size} className={cn("nook-widget-body relative isolate h-full overflow-hidden rounded-[inherit] p-4", editing && "pointer-events-none")}>
        <def.Body size={size} opts={opts} look={look} wkey={wkey} />
      </div>
    </Card>
  );
}
