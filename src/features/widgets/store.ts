"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Cell } from "./grid";

export type WidgetId =
  | "clock"
  | "focus"
  | "worldclock"
  | "today"
  | "task"
  | "exam"
  | "notes"
  | "weather"
  | "music"
  | "sounds"
  | "countdown"
  | "alarm"
  | "week"
  | "streak"
  | "calendar"
  | "quote"
  | "together"
  | "breathe"
  | "todo"
  | "subjects"
  | "scene"
  | "sunmoon"
  | "daycount"
  | "habits"
  | "cards"
  | "done"
  | "friends";
/** small 1×1 · medium 2×1 · large 2×2 */
export type SizeKey = "s" | "m" | "l";
/**
 * One widget on a page. Like iOS you can have the same widget many times (two
 * clocks, three notes…), each with its own size, place and options. A key is
 * "<type>" or "<type>~<suffix>"; the type is the part before "~".
 */
export type WidgetKey = string;
export const typeOf = (key: WidgetKey) => key.split("~")[0] as WidgetId;
/** a grid cell (see grid.ts) */
export type WidgetPos = Cell;
/** each mode is a page of widgets, like home screen pages */
export type Page = "home" | "focus" | "ambient" | "desk";
export const PAGES: Page[] = ["home", "focus", "ambient", "desk"];

/** a widget's own settings (iOS "Edit Widget"): option key → chosen value */
export type WidgetOpts = Record<string, string>;

export interface Board {
  /** the widgets on this page (instance keys), in the order they were added */
  ids: WidgetKey[];
  /** where each sits (missing = the first free spot) */
  pos: Partial<Record<WidgetKey, WidgetPos>>;
  /** the size each is shown at (missing = its default) */
  size: Partial<Record<WidgetKey, SizeKey>>;
}

/**
 * What a new room looks like. 時鐘 and 專注 keep their middle for the clock /
 * timer; a couple of glances sit beside it. 氛圍 is just the scene. 主畫面 is the
 * desktop for as many widgets as you like.
 */
export const DEFAULT_BOARDS: Record<Page, Board> = {
  home: { ids: ["today", "weather"], pos: {}, size: {} },
  focus: { ids: ["task", "today"], pos: {}, size: {} },
  ambient: { ids: [], pos: {}, size: {} },
  desk: {
    ids: ["calendar", "week", "weather", "music", "task", "exam", "quote", "today"],
    pos: {},
    size: { calendar: "l", today: "m" },
  },
};

interface WidgetState {
  boards: Record<Page, Board>;
  /** each widget's own options, by instance key */
  opts: Partial<Record<WidgetKey, WidgetOpts>>;
  /** edit mode (iOS jiggle / macOS "Edit Widgets"): not persisted */
  editing: boolean;
  /** add another one of this widget; returns its key */
  add: (page: Page, type: WidgetId, size?: SizeKey) => WidgetKey;
  remove: (page: Page, key: WidgetKey) => void;
  /** move a widget to another page (keeps its size and options) */
  move: (from: Page, to: Page, key: WidgetKey) => void;
  setSize: (page: Page, key: WidgetKey, s: SizeKey) => void;
  place: (page: Page, key: WidgetKey, p: WidgetPos | null) => void;
  placeAll: (page: Page, p: Partial<Record<WidgetKey, WidgetPos>>) => void;
  resetPositions: (page: Page) => void;
  setOpt: (key: WidgetKey, opt: string, value: string) => void;
  /** what a widget keeps of its own (a habit list, flash cards, a date to count to), by instance key */
  data: Partial<Record<WidgetKey, unknown>>;
  setData: (key: WidgetKey, value: unknown) => void;
  setEditing: (v: boolean) => void;
}

const edit = (s: WidgetState, page: Page, f: (b: Board) => Board) => ({
  boards: { ...s.boards, [page]: f(s.boards[page]) },
});

export const useWidgets = create<WidgetState>()(
  persist(
    (set, get) => ({
      boards: DEFAULT_BOARDS,
      opts: {},
      data: {},
      setData: (key, value) => set((s) => ({ data: { ...s.data, [key]: value } })),
      editing: false,
      add: (page, type, size) => {
        // a fresh key, never one in use on any page (its options are its own)
        const used = new Set(Object.values(get().boards).flatMap((b) => b.ids));
        let key: WidgetKey = type;
        while (used.has(key)) key = `${type}~${Math.random().toString(36).slice(2, 7)}`;
        set((s) => ({
          ...edit(s, page, (b) => ({
            ids: [...b.ids, key],
            pos: b.pos,
            size: size ? { ...b.size, [key]: size } : b.size,
          })),
          opts: Object.fromEntries(Object.entries(s.opts).filter(([k]) => k !== key)),
        }));
        return key;
      },
      remove: (page, key) =>
        set((s) =>
          edit(s, page, (b) => {
            const { [key]: _p, ...pos } = b.pos; // eslint-disable-line @typescript-eslint/no-unused-vars
            const { [key]: _s, ...size } = b.size; // eslint-disable-line @typescript-eslint/no-unused-vars
            return { ids: b.ids.filter((x) => x !== key), pos, size };
          }),
        ),
      move: (from, to, key) =>
        set((s) => {
          if (from === to) return s;
          const src = s.boards[from];
          const dst = s.boards[to];
          const { [key]: _p, ...pos } = src.pos; // eslint-disable-line @typescript-eslint/no-unused-vars
          const { [key]: sz, ...size } = src.size;
          return {
            boards: {
              ...s.boards,
              [from]: { ids: src.ids.filter((x) => x !== key), pos, size },
              [to]: { ...dst, ids: [...dst.ids.filter((x) => x !== key), key], size: sz ? { ...dst.size, [key]: sz } : dst.size },
            },
          };
        }),
      setSize: (page, id, v) => set((s) => edit(s, page, (b) => ({ ...b, size: { ...b.size, [id]: v } }))),
      place: (page, id, p) =>
        set((s) =>
          edit(s, page, (b) => {
            const { [id]: _, ...rest } = b.pos; // eslint-disable-line @typescript-eslint/no-unused-vars
            return { ...b, pos: p ? { ...rest, [id]: p } : rest };
          }),
        ),
      placeAll: (page, p) => set((s) => edit(s, page, (b) => ({ ...b, pos: { ...b.pos, ...p } }))),
      resetPositions: (page) => set((s) => edit(s, page, (b) => ({ ...b, pos: {} }))),
      setOpt: (key, opt, value) =>
        set((s) => ({
          opts: { ...s.opts, [key]: { ...s.opts[key], [opt]: value } },
        })),
      setEditing: (editing) => set({ editing }),
    }),
    {
      name: "nook-widgets",
      version: 4,
      migrate: (old, v) => {
        const o = old as Partial<WidgetState> & {
          show?: Record<string, string>;
          size?: Record<string, SizeKey>;
        };
        if (v < 4) {
          // v4: each mode is a page of widgets, plus 主畫面 (a desktop for many). What you had
          // on screen moves to 主畫面; 時鐘 / 專注 start light, beside the clock / timer.
          const show = o.show ?? {};
          const had = Object.keys(show).filter((k) => show[k] && show[k] !== "off") as WidgetId[];
          const size = o.size ?? {};
          return {
            boards: {
              ...DEFAULT_BOARDS,
              desk: had.length
                ? {
                    ids: had,
                    pos: {},
                    size: Object.fromEntries(had.filter((id) => size[id]).map((id) => [id, size[id]])),
                  }
                : DEFAULT_BOARDS.desk,
            },
            opts: o.opts ?? {},
          } as unknown as WidgetState;
        }
        return o as WidgetState;
      },
      partialize: (s) => ({ boards: s.boards, opts: s.opts, data: s.data }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<WidgetState>;
        const boards = { ...DEFAULT_BOARDS, ...(p.boards ?? {}) };
        return { ...current, ...p, editing: false, boards, opts: p.opts ?? {}, data: p.data ?? {} };
      },
    },
  ),
);
