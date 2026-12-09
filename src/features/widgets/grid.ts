/**
 * The widget grid, iPadOS / macOS style: fixed-size cells, widgets come in a few
 * sizes (in cells), and every widget sits exactly on the grid. Columns are
 * counted from the right edge (0 = rightmost), so a layout made on a wide
 * screen keeps hugging the right side on a narrower one.
 */

export const CELL = 152;
export const GAP = 16;
export const STEP = CELL + GAP;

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
  /** pixel position of the top-left cell */
  x0: number;
  y0: number;
  /** how unplaced widgets fill in: down the right-hand column (desktop) or row by row (phone, like iOS) */
  flow?: "column" | "row";
}

export const px = (cells: number) => cells * STEP - GAP;

/** The grid that fits this viewport (leaves room for the top bar and the toolbars). */
export function gridFor(vw: number, vh: number, edge: number, phone: boolean, phoneHome = false): Grid {
  // on a phone's home screen the clock keeps the top half; widgets take the bottom
  const top = phone ? (phoneHome ? Math.round(vh * 0.46) : 72) : edge + 48;
  const bottom = vh - (phone ? 96 : edge + 72);
  const cols = Math.max(1, Math.floor((vw - 2 * edge + GAP) / STEP));
  const rows = Math.max(1, Math.floor((bottom - top + GAP) / STEP));
  const w = px(cols);
  return { cols, rows, x0: phone ? (vw - w) / 2 : vw - edge - w, y0: top, flow: phone ? "row" : "column" };
}

/** Pixel box of a widget at a cell. */
export function boxOf(cell: Cell, size: Size, g: Grid) {
  return { left: g.x0 + (g.cols - cell.c - size.w) * STEP, top: g.y0 + cell.r * STEP, width: px(size.w), height: px(size.h) };
}

const clampCell = (cell: Cell, size: Size, g: Grid): Cell => ({
  c: Math.min(Math.max(0, cell.c), Math.max(0, g.cols - size.w)),
  r: Math.min(Math.max(0, cell.r), Math.max(0, g.rows - size.h)),
});

/** The nearest cell to a pixel position (where a dragged widget would land). */
export function snap(left: number, top: number, size: Size, g: Grid): Cell {
  const fromLeft = Math.round((left - g.x0) / STEP);
  return clampCell({ c: g.cols - size.w - fromLeft, r: Math.round((top - g.y0) / STEP) }, size, g);
}

export interface Item<Id extends string> {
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
export function layout<Id extends string>(items: Item<Id>[], g: Grid): Map<Id, Cell> {
  const taken = new Set<string>();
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
      pick = all
        .filter((s) => fits(s, it.size))
        .sort((a, b) => Math.hypot(a.c - want.c, a.r - want.r) - Math.hypot(b.c - want.c, b.r - want.r))[0];
    } else pick = all.find((s) => fits(s, it.size));
    // no room at all (tiny window): stack below the grid rather than overlap
    pick ??= { c: 0, r: g.rows + out.size };
    take(pick, it.size);
    out.set(it.id, pick);
  }
  return out;
}
