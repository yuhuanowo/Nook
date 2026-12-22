import { afterEach, describe, expect, it, vi } from "vitest";

// the guarded fetch (pinning, redirects) has its own tests; here it is the page-reading code that is under test
const gf = vi.hoisted(() => ({ impl: null as null | ((u: string) => Promise<Response>) }));
vi.mock("@/lib/net/guarded-fetch", async (orig) => ({ ...(await orig<typeof import("@/lib/net/guarded-fetch")>()), guardedFetch: (u: string) => gf.impl!(u) }));
import { UrlError } from "@/lib/net/safe-url";
import { fetchReadable, readableHtml } from "./sources";
import { searchWeb } from "@/lib/agent/search";

const env = { ...process.env };
afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...env };
});

const PAGE = `<html><head><title>連鎖律 - 例子</title><script>evil()</script></head><body>
<nav>首頁 | 關於</nav>
<article><h1>連鎖律</h1><p>${"連鎖律說明合成函數的導數等於外層導數乘以內層導數。".repeat(8)}</p><p>例如 (sin x²)' = cos x² · 2x。</p></article>
<footer>版權所有</footer></body></html>`;

describe("reading a web page", () => {
  it("keeps the article, not the page's furniture", () => {
    const r = readableHtml(PAGE, "https://example.org/chain");
    expect(r.title).toContain("連鎖律");
    expect(r.text).toContain("合成函數的導數");
    expect(r.text).not.toContain("evil()");
    expect(r.text).not.toContain("版權所有");
  });

  it("refuses private addresses before connecting, and what the guarded fetch refuses (a redirect inside)", async () => {
    delete process.env.NOOK_CALDAV_ALLOW_PRIVATE;
    gf.impl = async () => {
      throw new Error("must not connect");
    };
    await expect(fetchReadable("http://example.org/")).rejects.toThrow(/https/);
    await expect(fetchReadable("https://127.0.0.1/admin")).rejects.toThrow(/內部網路/);
    await expect(fetchReadable("https://[::ffff:7f00:1]/admin")).rejects.toThrow(/內部網路/);
    gf.impl = async () => {
      throw new UrlError("url.private");
    };
    await expect(fetchReadable("https://93.184.216.34/")).rejects.toThrow(/內部網路/);
  });

  it("reads a public page, at the address it ended up at after redirects", async () => {
    delete process.env.NOOK_CALDAV_ALLOW_PRIVATE;
    gf.impl = async () => {
      const r = new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
      Object.defineProperty(r, "url", { value: "https://93.184.216.34/chain" });
      return r;
    };
    const r = await fetchReadable("https://93.184.216.34/old");
    expect(r.url).toBe("https://93.184.216.34/chain");
    expect(r.text).toContain("連鎖律");
  });

  it("gives up on a page that is too big or can't be reached", async () => {
    delete process.env.NOOK_CALDAV_ALLOW_PRIVATE;
    gf.impl = async () => new Response("x", { headers: { "content-length": String(10 * 1024 * 1024) } });
    await expect(fetchReadable("https://93.184.216.34/big")).rejects.toThrow();
    gf.impl = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(fetchReadable("https://93.184.216.34/down")).rejects.toThrow();
  });
});

describe("search without a configured provider", () => {
  it("uses Wikipedia, Chinese first for a Chinese query, and says so in the titles", async () => {
    delete process.env.NOOK_SEARCH_PROVIDER;
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      urls.push(u);
      return Response.json({ query: { search: [{ title: "連鎖律", snippet: '<span class="searchmatch">連鎖律</span>是微積分中的求導法則' }] } });
    });
    const hits = await searchWeb("連鎖律", 3);
    expect(urls[0]).toMatch(/^https:\/\/zh\.wikipedia\.org\/w\/api\.php/);
    expect(hits[0]).toEqual({ title: "連鎖律（維基百科）", url: "https://zh.wikipedia.org/zh-tw/%E9%80%A3%E9%8E%96%E5%BE%8B", snippet: "連鎖律是微積分中的求導法則" });
  });
  it("gives Chinese titles as Taiwan writes them (链式法则 → 鏈式法則)", async () => {
    delete process.env.NOOK_SEARCH_PROVIDER;
    vi.stubGlobal("fetch", async (u: string) =>
      u.includes("varianttitles")
        ? Response.json({ query: { pages: { "1": { title: "链式法则", varianttitles: { "zh-tw": "鏈式法則", "zh-cn": "链式法则" } } } } })
        : Response.json({ query: { search: [{ title: "链式法则", snippet: "链式法则是…" }] } }),
    );
    const [h] = await searchWeb("連鎖律", 1);
    expect(h.title).toBe("鏈式法則（維基百科）");
    expect(h.url).toContain(encodeURIComponent("链式法则"));
  });

  it("can be turned off", async () => {
    process.env.NOOK_SEARCH_PROVIDER = "none";
    await expect(searchWeb("x")).rejects.toThrow();
  });
});
