"use client";

import { create } from "zustand";
import { layout, type Grid } from "./grid";
import { typeOf, useWidgets, type Page, type SizeKey, type WidgetId } from "./store";
import { SIZES, WIDGETS, sizeOf } from "./widgets";

/** The live grid and the clock's reserved cells, published by the widget layer. */
export const useGridInfo = create<{
  grid: Grid | null;
  reserved: string[];
  set: (g: Grid | null, r: string[]) => void;
}>()((set) => ({
  grid: null,
  reserved: [],
  set: (grid, reserved) => set({ grid, reserved }),
}));

/** Would another `id` at `size` fit on `page` next to what's already there (keeping theirs)? */
export function fits(page: Page, id: WidgetId, size: SizeKey): boolean {
  const { grid, reserved } = useGridInfo.getState();
  if (!grid) return true;
  if (SIZES[size].w > grid.cols) return false;
  const board = useWidgets.getState().boards[page];
  const others = board.ids.flatMap((k) => {
    const d = WIDGETS.find((w) => w.id === typeOf(k));
    return d
      ? [
          {
            id: k,
            size: SIZES[sizeOf(d, board.size[k])],
            want: board.pos[k] ?? null,
          },
        ]
      : [];
  });
  // the others keep their spots first; then is there room for a new one?
  const placed = layout([...others, { id: "\u0000new", size: SIZES[size], want: null }], grid, reserved);
  return placed.has("\u0000new");
}
