/** Which pages of each file have been read, so "the whole handout" can be checked page by page. */
export class PagesRead {
  private seen = new Map<string, Set<number>>();

  add(id: string, from: number, to: number) {
    const s = this.seen.get(id) ?? new Set<number>();
    for (let p = from; p <= to; p++) s.add(p);
    this.seen.set(id, s);
  }

  /** The first run of pages not read yet, or null when all were. */
  missing(id: string, pages: number): { from: number; to: number } | null {
    const s = this.seen.get(id);
    const n = Math.max(1, pages);
    // a file without page numbers counts as read once it was opened
    if (s && pages < 1) return null;
    for (let from = 1; from <= n; from++) {
      if (s?.has(from)) continue;
      let to = from;
      while (to < n && !s?.has(to + 1)) to++;
      return { from, to };
    }
    return null;
  }
}
