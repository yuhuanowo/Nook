import { anthropicHeaders, creds } from "./creds";

/*
 * Searching the web, two ways:
 *  1. The provider's own web search (the Messages API `web_search` server tool, which
 *     the SDK's WebSearch uses). Anthropic has it; a gateway has it when its provider
 *     implements it (e.g. a GLM endpoint). Probed per model once and cached; a 400
 *     "does not support … web_search" means no.
 *  2. Otherwise Nook's own `search_web` tool on a search backend set in env:
 *     NOOK_SEARCH_PROVIDER = tavily | brave | searxng, with NOOK_SEARCH_KEY (tavily, brave)
 *     or NOOK_SEARCH_URL (searxng). Every model can use it.
 */

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

const g = globalThis as { __nookWebSearch?: Map<string, { at: number; ok: boolean }> };
const cache: Map<string, { at: number; ok: boolean }> = (g.__nookWebSearch ??= new Map());
const DAY = 24 * 60 * 60_000;

/** Whether a provider error means "this model has no web search" (as opposed to a passing failure). */
export function saysNoWebSearch(status: number, body: string) {
  return status === 400 && /web_search|web search/i.test(body) && /not support|unsupported|not available|does not/i.test(body);
}

/** Does this model's provider run the web_search server tool? One tiny request, cached for a day. */
export async function providerWebSearch(model: string): Promise<boolean> {
  if (process.env.NOOK_PROVIDER_WEB_SEARCH === "0") return false;
  const ck = `${creds().id}|${model}`;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < (hit.ok ? DAY : DAY / 4)) return hit.ok;
  const base = creds().base;
  let ok = false;
  try {
    const r = await fetch(`${base}/v1/messages`, {
      method: "POST",
      headers: { ...anthropicHeaders(), "content-type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: 16,
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }],
        messages: [{ role: "user", content: "Reply with OK. Do not search." }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const text = r.ok ? "" : await r.text().catch(() => "");
    if (r.ok) ok = true;
    else if (saysNoWebSearch(r.status, text)) ok = false;
    else return false; // rate limit, outage: don't remember an answer we didn't get
  } catch {
    return false;
  }
  cache.set(ck, { at: Date.now(), ok });
  return ok;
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
