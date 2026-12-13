import type { StreamingSource, StreamingToken } from "@yuhuanowo/yunui/chat";

/**
 * The companion marks a claim it took from a web page with the page's domain in square brackets at the
 * end of the sentence ("…導數 [wikipedia.org]"; the persona prompt asks for this). This turns those markers
 * into YunUI citation tokens, mapped to the turn's sources by domain. A marker that matches no source of
 * the turn (or is followed by "(", i.e. a Markdown link) stays plain text.
 */

const MARK = /\[((?:[a-z0-9-]+\.)+[a-z]{2,})\](?!\()/gi;
const host = (d: string) =>
  d
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");

type Src = Pick<StreamingSource, "id" | "domain">;

/** The source a marker names: its own domain, or a page below it (zh.wikipedia.org for [wikipedia.org]). */
export function sourceForDomain(domain: string, sources: readonly Src[]): Src | undefined {
  const d = host(domain);
  const of = (s: Src) => host(s.domain ?? "");
  return sources.find((s) => of(s) === d) ?? sources.find((s) => of(s).endsWith(`.${d}`));
}

export function citeTokens(text: string, sources: readonly Src[]): StreamingToken[] {
  if (!text) return [];
  if (!sources.length || !text.includes("[")) return [{ id: "answer", text }];
  const out: StreamingToken[] = [];
  let at = 0;
  let n = 0;
  for (const m of text.matchAll(MARK)) {
    const src = sourceForDomain(m[1], sources);
    if (!src) continue;
    const i = m.index!;
    // the space the model left before the marker goes: the chip brings its own margin
    const before = text.slice(at, i).replace(/[ \t]+$/, "");
    if (before) out.push({ id: `t${n}`, text: before });
    out.push({ id: `c${n++}`, text: host(m[1]), cite: true, sourceId: src.id });
    at = i + m[0].length;
  }
  if (!n) return [{ id: "answer", text }];
  if (at < text.length) out.push({ id: `t${n}`, text: text.slice(at) });
  return out;
}
