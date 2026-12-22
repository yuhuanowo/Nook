/**
 * Keeping the companion's unprompted lines from repeating: the same topic in new words, and the same
 * once-a-day moment said twice when two tabs ask at once.
 */

/** Pieces of a line to compare: CJK cut into 2-character runs, Latin words and numbers whole; punctuation dropped. */
export function pieces(text: string): Set<string> {
  const out = new Set<string>();
  for (const run of text.toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|[a-z0-9]+/gu) ?? []) {
    if (/^[a-z0-9]+$/.test(run)) {
      if (run.length > 1) out.add(run);
      continue;
    }
    if (run.length === 1) out.add(run);
    for (let i = 0; i + 1 < run.length; i++) out.add(run.slice(i, i + 2));
  }
  return out;
}

/** How much of the shorter line the other one says too (0..1): overlap over the smaller set, so rewording around the same core still counts. */
export function overlap(a: string, b: string): number {
  const x = pieces(a);
  const y = pieces(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const p of x) if (y.has(p)) both++;
  return both / Math.min(x.size, y.size);
}

/**
 * Whether a new line brings up what a recent one did, by meaning: the cosine of their embeddings. Measured with
 * gemini-embedding-2 on real lines: the same unfinished topic in new words 0.86–0.92, different topics at most 0.72.
 */
export const SAME_TOPIC = 0.8;
export function repeatsByMeaning(sims: readonly number[], threshold = SAME_TOPIC): boolean {
  return sims.some((c) => c >= threshold);
}

/** Without an embedding model: only a near copy (most of the shorter line's pieces in the other) counts as a repeat. */
export function nearCopy(say: string, recent: readonly string[], threshold = 0.7): boolean {
  return recent.some((r) => overlap(say, r) >= threshold);
}

const chains = new Map<string, Promise<unknown>>();
/**
 * Run `fn` alone for `key` in this server process: a second call waits for the first to finish (check, then
 * write, with nothing in between). Nook runs as one process; with several, this would need a database lock.
 */
export function alone<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const before = chains.get(key) ?? Promise.resolve();
  const run = before.then(fn, fn);
  const tail = run.catch(() => {});
  chains.set(key, tail);
  void tail.then(() => chains.get(key) === tail && chains.delete(key));
  return run;
}
