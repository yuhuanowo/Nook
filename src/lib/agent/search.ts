import { creds } from "./creds";

/*
 * Searching the web, two ways:
 *  1. The provider's own web search (the Messages API `web_search` server tool, which
 *     the SDK's WebSearch uses). Anthropic has it; a gateway has it when its provider
 *     implements it (e.g. a GLM endpoint). Known for Anthropic's API and by env; for another
 *     gateway, learned on first use (a "does not support … web_search" error means no). Never probed.
 *  2. Otherwise Nook's own `search_web` tool on a search backend set in env:
 *     NOOK_SEARCH_PROVIDER = tavily | brave | searxng, with NOOK_SEARCH_KEY (tavily, brave)
 *     or NOOK_SEARCH_URL (searxng). Every model can use it.
 */

interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

// models whose provider turned out not to run web_search, learned when the companion tried it (until a restart)
const g = globalThis as { __nookNoWebSearch?: Set<string> };
const without: Set<string> = (g.__nookNoWebSearch ??= new Set());

/** Whether a failed WebSearch call (the CLI's error, with the provider's message in it) means "this model has no web search". */
export const searchUnsupported = (text: string) => /web_search|web search/i.test(text) && /not support|unsupported|not available|does not|invalid.*tool|unknown.*tool/i.test(text);

/**
 * Does this model's provider run the web_search server tool (what the SDK's WebSearch uses)? Decided without
 * asking the model: NOOK_PROVIDER_WEB_SEARCH=1/0 says so; Anthropic's own API has it; a model that already failed
 * with "not supported" doesn't. Any other gateway is "maybe": WebSearch is offered next to search_web, and its
 * first real use tells (searchFailed below), with no request spent on finding out.
 */
export function providerWebSearch(model: string): boolean | "maybe" {
  const forced = process.env.NOOK_PROVIDER_WEB_SEARCH;
  if (forced === "0") return false;
  if (without.has(`${creds().id}|${model}`)) return false;
  if (forced === "1") return true;
  try {
    if (new URL(creds().base).hostname === "api.anthropic.com") return true;
  } catch {
    /* no base: the default (Anthropic) */
    return true;
  }
  return "maybe";
}

/** A WebSearch call failed: if the provider said it has no web search, remember that for this model. */
export function searchFailed(model: string, text: string): boolean {
  if (!searchUnsupported(text)) return false;
  without.add(`${creds().id}|${model}`);
  return true;
}

/**
 * The search backend: tavily / brave (NOOK_SEARCH_KEY), searxng (NOOK_SEARCH_URL), or — with
 * nothing configured — Wikipedia's own search API (no key; encyclopedic, good for study
 * questions, and said plainly in the results). NOOK_SEARCH_PROVIDER=none turns search off.
 */
export const searchBackend = () => {
  const p = (process.env.NOOK_SEARCH_PROVIDER || "").toLowerCase();
  if (p === "none" || p === "off") return null;
  if (p === "tavily" || p === "brave") return process.env.NOOK_SEARCH_KEY ? p : null;
  if (p === "searxng") return process.env.NOOK_SEARCH_URL ? p : null;
  return "wikipedia";
};

/**
 * zh.wikipedia titles as Taiwan writes them: the search API answers in the page's stored script
 * (often simplified, 链式法则); its varianttitles give zh-tw (鏈式法則). One request for many titles.
 */
export async function zhTwWikiTitles(titles: string[], signal?: AbortSignal): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!titles.length) return out;
  try {
    const u = `https://zh.wikipedia.org/w/api.php?action=query&prop=info&inprop=varianttitles&format=json&titles=${encodeURIComponent(titles.slice(0, 50).join("|"))}`;
    const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "NookStudyReader/1.0" }, signal: signal ?? AbortSignal.timeout(8000) });
    if (!r.ok) return out;
    const j = (await r.json()) as { query?: { pages?: Record<string, { title: string; varianttitles?: Record<string, string> }>; normalized?: { from: string; to: string }[] } };
    for (const p of Object.values(j.query?.pages ?? {})) if (p.varianttitles?.["zh-tw"]) out.set(p.title, p.varianttitles["zh-tw"]);
    for (const n of j.query?.normalized ?? []) if (out.has(n.to)) out.set(n.from, out.get(n.to)!);
  } catch {
    /* keep the stored titles */
  }
  return out;
}

/** Wikipedia (zh first when the query has Chinese, else en): titles, page URLs and plain-text snippets. */
async function searchWikipedia(query: string, n: number, signal: AbortSignal): Promise<SearchHit[]> {
  const langs = /\p{Script=Han}/u.test(query) ? ["zh", "en"] : ["en", "zh"];
  for (const lang of langs) {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=${n}&srsearch=${encodeURIComponent(query)}${lang === "zh" ? "&variant=zh-tw" : ""}`;
    // a generic client name (no contact details)
    const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "NookStudyReader/1.0" }, signal });
    if (!r.ok) continue;
    const j = (await r.json()) as { query?: { search?: { title: string; snippet: string }[] } };
    const hits = (j.query?.search ?? []).map((x) => ({
      title: `${x.title}（維基百科）`,
      url: `https://${lang}.wikipedia.org/${lang === "zh" ? "zh-tw" : "wiki"}/${encodeURIComponent(x.title.replace(/ /g, "_"))}`,
      snippet: x.snippet
        .replace(/<[^>]+>/g, "")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .slice(0, 400),
    }));
    if (lang === "zh" && hits.length) {
      const tw = await zhTwWikiTitles(
        (j.query?.search ?? []).map((x) => x.title),
        signal,
      );
      return hits.map((h, i) => {
        const t = j.query!.search![i].title;
        return tw.has(t) ? { ...h, title: `${tw.get(t)}（維基百科）` } : h;
      });
    }
    if (hits.length) return hits;
  }
  return [];
}

/** Search with the configured backend. */
export async function searchWeb(query: string, n = 5): Promise<SearchHit[]> {
  const backend = searchBackend();
  const signal = AbortSignal.timeout(15_000);
  if (backend === "tavily") {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.NOOK_SEARCH_KEY}` },
      body: JSON.stringify({ query, max_results: n, search_depth: "basic" }),
      signal,
    });
    if (!r.ok) throw new Error(`search ${r.status}`);
    const j = (await r.json()) as { results?: { title: string; url: string; content?: string }[] };
    return (j.results ?? []).map((x) => ({ title: x.title, url: x.url, snippet: (x.content ?? "").slice(0, 400) }));
  }
  if (backend === "brave") {
    const r = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${n}`, {
      headers: { accept: "application/json", "x-subscription-token": process.env.NOOK_SEARCH_KEY! },
      signal,
    });
    if (!r.ok) throw new Error(`search ${r.status}`);
    const j = (await r.json()) as { web?: { results?: { title: string; url: string; description?: string }[] } };
    return (j.web?.results ?? []).slice(0, n).map((x) => ({ title: x.title, url: x.url, snippet: (x.description ?? "").replace(/<[^>]+>/g, "").slice(0, 400) }));
  }
  if (backend === "searxng") {
    const base = process.env.NOOK_SEARCH_URL!.replace(/\/+$/, "");
    const r = await fetch(`${base}/search?q=${encodeURIComponent(query)}&format=json`, { headers: { accept: "application/json" }, signal });
    if (!r.ok) throw new Error(`search ${r.status}`);
    const j = (await r.json()) as { results?: { title: string; url: string; content?: string }[] };
    return (j.results ?? []).slice(0, n).map((x) => ({ title: x.title, url: x.url, snippet: (x.content ?? "").slice(0, 400) }));
  }
  if (backend === "wikipedia") return searchWikipedia(query, n, signal);
  throw new Error("沒有設定搜尋服務");
}
