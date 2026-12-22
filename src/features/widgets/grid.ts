/**
 * The widget grid, iPadOS / macOS style: cells, widgets in a few sizes (in
 * cells), every widget exactly on the grid. The grid fills the room's usable
 * area (between the top bar and the toolbars), its cell size follows the window
 * (≈176px, between 148 and 208), and it sits centred — equal margins all round.
 * Columns are counted from the right edge (0 = rightmost).
 */

export const GAP = 16;
/** the cell size widgets were designed at (previews in the gallery use it) */
const CELL = 152;
export const STEP = CELL + GAP;
const TARGET = 176;
const MIN_CELL = 148;
const MAX_CELL = 208;

export interface Size {
  w: number;
  h: number;
}
export interface Cell {
  /** column of the widget's right edge, counted from the right */
  c: number;
  r: number;
}
export interface Grid {
  cols: number;
  rows: number;
  /** cell size in px (gap is GAP) */
  cell: number;
  /** pixel position of the top-left cell */
  x0: number;
  y0: number;
  /** how unplaced widgets fill in: down the right-hand column (desktop) or row by row (phone, like iOS) */
  flow?: "column" | "row";
  /** top of the usable area (a grid taller than the window starts here and scrolls) */
  top?: number;
}

/** The same grid with more rows, starting at the top of the usable area: a page that scrolls. */
export const taller = (g: Grid, rows: number): Grid => ({ ...g, rows, y0: g.top ?? g.y0 });

/** Width of `cells` cells at the design size (gallery previews). */
export const px = (cells: number) => cells * STEP - GAP;
/** Width of `cells` cells on this grid. */
export const span = (cells: number, g: Grid) => cells * (g.cell + GAP) - GAP;
export const stepOf = (g: Grid) => g.cell + GAP;

/** The grid that fills this viewport's usable area, centred; `safe` is what the status bar and the home bar take. */
export function gridFor(vw: number, vh: number, edge: number, phone: boolean, safe = { top: 0, bottom: 0 }): Grid {
  // phones (and a narrow iPad window): the countdown chip has its own row under the brand, down to 108
  const top = (phone ? 116 : edge + 48) + safe.top;
  const bottom = vh - (phone ? 96 : edge + 64) - safe.bottom;
  const availW = vw - 2 * (phone ? 16 : edge);
  const availH = Math.max(0, bottom - top);
  // columns and rows at about TARGET, then the cell that fills one direction exactly
  // (the other is centred); never smaller than MIN_CELL, never larger than MAX_CELL
  const wantCols = phone ? 2 : Math.max(1, Math.round((availW + GAP) / (TARGET + GAP)));
  const wantRows = Math.max(1, Math.round((availH + GAP) / (TARGET + GAP)));
  const byW = (availW + GAP) / wantCols - GAP;
  const byH = (availH + GAP) / wantRows - GAP;
  const cell = Math.floor(Math.min(MAX_CELL, Math.max(MIN_CELL, phone ? byW : Math.min(byW, byH))));
  const fitCols = Math.max(1, Math.floor((availW + GAP) / (cell + GAP)));
  const rows = Math.max(1, Math.floor((availH + GAP) / (cell + GAP)));
  const w = fitCols * (cell + GAP) - GAP;
  const h = rows * (cell + GAP) - GAP;
  return {
    cols: fitCols,
    rows,
    cell,
    x0: Math.round((vw - w) / 2),
    y0: Math.round(top + (availH - h) / 2),
    flow: phone ? "row" : "column",
    top,
  };
}

/** Pixel box of a widget at a cell. */
export function boxOf(cell: Cell, size: Size, g: Grid) {
  const st = stepOf(g);
  return {
    left: g.x0 + (g.cols - cell.c - size.w) * st,
    top: g.y0 + cell.r * st,
    width: span(size.w, g),
    height: span(size.h, g),
  };
}

const clampCell = (cell: Cell, size: Size, g: Grid): Cell => ({
  c: Math.min(Math.max(0, cell.c), Math.max(0, g.cols - size.w)),
  r: Math.min(Math.max(0, cell.r), Math.max(0, g.rows - size.h)),
});

/** The nearest cell to a pixel position (where a dragged widget would land). */
export function snap(left: number, top: number, size: Size, g: Grid): Cell {
  const st = stepOf(g);
  const fromLeft = Math.round((left - g.x0) / st);
  return clampCell({ c: g.cols - size.w - fromLeft, r: Math.round((top - g.y0) / st) }, size, g);
}

interface Item<Id extends string> {
  id: Id;
  size: Size;
  /** where it wants to be; null = put it in the first free spot */
  want: Cell | null;
}

/**
 * Place every item without overlaps. Items that want a cell get it if it is
 * free, otherwise the nearest free one; items without one fill the right-hand
 * column(s) top to bottom, like a fresh home screen. Order = priority.
 */
export function layout<Id extends string>(items: Item<Id>[], g: Grid, blocked: Iterable<string> = []): Map<Id, Cell> {
  // cells nobody may use (the clock / timer's area), as "c,r"
  const taken = new Set<string>(blocked);
  const key = (c: number, r: number) => `${c},${r}`;
  const fits = (cell: Cell, s: Size) => {
    for (let dc = 0; dc < s.w; dc++) for (let dr = 0; dr < s.h; dr++) if (taken.has(key(cell.c + dc, cell.r + dr))) return false;
    return true;
  };
  const take = (cell: Cell, s: Size) => {
    for (let dc = 0; dc < s.w; dc++) for (let dr = 0; dr < s.h; dr++) taken.add(key(cell.c + dc, cell.r + dr));
  };
  // every spot a widget of this size could take, in "fresh home screen" order (right column first, top down)
  const spots = (s: Size) => {
    const out: Cell[] = [];
    const maxC = Math.max(0, g.cols - s.w);
    const maxR = Math.max(0, g.rows - s.h);
    if (g.flow === "row")
      // left to right, top down (c counts from the right, so the leftmost spot is maxC)
      for (let r = 0; r <= maxR; r++) for (let c = maxC; c >= 0; c--) out.push({ c, r });
    else for (let c = 0; c <= maxC; c++) for (let r = 0; r <= maxR; r++) out.push({ c, r });
    return out;
  };

  const out = new Map<Id, Cell>();
  const ordered = [...items.filter((i) => i.want), ...items.filter((i) => !i.want)];
  for (const it of ordered) {
    const all = spots(it.size);
    let pick: Cell | undefined;
    if (it.want) {
      const want = clampCell(it.want, it.size, g);
      pick = all.filter((s) => fits(s, it.size)).sort((a, b) => Math.hypot(a.c - want.c, a.r - want.r) - Math.hypot(b.c - want.c, b.r - want.r))[0];
    } else pick = all.find((s) => fits(s, it.size));
    // no room left: it isn't placed (the caller hides it) — never on top of something
    if (!pick) continue;
    take(pick, it.size);
    out.set(it.id, pick);
  }
  return out;
}

/** Every cell a pixel rectangle touches (plus a little air), as "c,r" — the reserved area. */
export function cellsUnder(rect: { left: number; top: number; right: number; bottom: number }, g: Grid, air = 8): string[] {
  const out: string[] = [];
  for (let c = 0; c < g.cols; c++)
    for (let r = 0; r < g.rows; r++) {
      const b = boxOf({ c, r }, { w: 1, h: 1 }, g);
      if (b.left < rect.right + air && b.left + b.width > rect.left - air && b.top < rect.bottom + air && b.top + b.height > rect.top - air) out.push(`${c},${r}`);
    }
  return out;
}
