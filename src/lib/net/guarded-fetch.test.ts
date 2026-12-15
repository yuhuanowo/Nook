import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as { url: string; lookup: ((h: string, o: object, cb: (...a: unknown[]) => void) => void) | undefined; headers: Record<string, string>; method: string }[]);
const script = vi.hoisted(() => ({ next: [] as { status: number; headers?: Record<string, string>; body?: string }[] }));

vi.mock("node:https", async () => {
  const mod = {
    request(url: URL, opts: { lookup?: never; headers: Record<string, string>; method: string }, cb: (r: unknown) => void) {
      calls.push({ url: url.href, lookup: opts.lookup, headers: opts.headers, method: opts.method });
      const req = new EventEmitter() as EventEmitter & { write: () => void; end: () => void };
      req.write = () => {};
      req.end = () => {
        const r = script.next.shift()!;
        const res = new PassThrough() as PassThrough & { statusCode: number; statusMessage: string; headers: Record<string, string> };
        res.statusCode = r.status;
        res.statusMessage = "";
        res.headers = r.headers ?? {};
        queueMicrotask(() => {
          cb(res);
          res.end(r.body ?? "");
        });
      };
      return req;
    },
  };
  return { default: mod, ...mod };
});

import { _setResolver, guardedFetch } from "./guarded-fetch";
import { UrlError } from "./safe-url";

const env = { ...process.env };
beforeEach(() => {
  calls.length = 0;
  script.next = [];
  delete process.env.NOOK_CALDAV_ALLOW_PRIVATE;
});
afterEach(() => {
  process.env = { ...env };
  _setResolver(null);
});

describe("guardedFetch (strict)", () => {
  it("connects to the address it validated, not to whatever the name resolves to later", async () => {
    let lookups = 0;
    _setResolver(async () => (++lookups, [{ address: "93.184.216.34", family: 4 }]));
    script.next = [{ status: 200, body: "hi" }];
    const r = await guardedFetch("https://example.test/x");
    expect(await r.text()).toBe("hi");
    expect(lookups).toBe(1);
    const pin = calls[0].lookup!;
    const seen: unknown[] = [];
    pin("example.test", {}, (...a) => seen.push(a));
    pin("example.test", { all: true }, (...a) => seen.push(a));
    expect(seen).toEqual([
      [null, "93.184.216.34", 4],
      [null, [{ address: "93.184.216.34", family: 4 }]],
    ]);
  });

  it("refuses internal literals and plain http without connecting", async () => {
    for (const u of [
      "https://127.0.0.1/",
      "https://[::ffff:7f00:1]/",
      "https://[::1]/",
      "https://169.254.169.254/latest",
      "https://0x7f.1/",
      "https://2130706433/",
      "https://[64:ff9b::7f00:1]/",
      "https://198.18.0.1/",
    ])
      await expect(guardedFetch(u)).rejects.toMatchObject({ key: "url.private" });
    await expect(guardedFetch("http://example.test/")).rejects.toBeInstanceOf(UrlError);
    await expect(guardedFetch("https://user:pw@example.test/")).rejects.toMatchObject({ key: "url.credentials" });
    expect(calls).toHaveLength(0);
  });

  it("re-checks every redirect, and drops credentials when the origin changes", async () => {
    _setResolver(async (h) => {
      if (h === "evil.test") throw new UrlError("url.private");
      return [{ address: "93.184.216.34", family: 4 }];
    });
    script.next = [
      { status: 302, headers: { location: "https://other.test/next" } },
      { status: 200, body: "ok" },
    ];
    const r = await guardedFetch("https://a.test/", { headers: { authorization: "Basic x", accept: "a" } });
    expect(await r.text()).toBe("ok");
    expect(calls.map((c) => c.url)).toEqual(["https://a.test/", "https://other.test/next"]);
    expect(calls[0].headers.authorization).toBe("Basic x");
    expect(calls[1].headers.authorization).toBeUndefined();

    script.next = [{ status: 302, headers: { location: "https://evil.test/" } }];
    await expect(guardedFetch("https://a.test/")).rejects.toMatchObject({ key: "url.private" });
    script.next = [{ status: 302, headers: { location: "http://a.test/" } }];
    await expect(guardedFetch("https://a.test/")).rejects.toBeInstanceOf(UrlError);
  });

  it("returns a redirect as is when asked not to follow, and stops redirect loops", async () => {
    _setResolver(async () => [{ address: "93.184.216.34", family: 4 }]);
    script.next = [{ status: 301, headers: { location: "/y" } }];
    expect((await guardedFetch("https://a.test/", { redirect: "manual" })).status).toBe(301);
    script.next = Array.from({ length: 10 }, () => ({ status: 302, headers: { location: "/loop" } }));
    await expect(guardedFetch("https://a.test/")).rejects.toThrow(/redirect/);
  });

  it("caps the body", async () => {
    _setResolver(async () => [{ address: "93.184.216.34", family: 4 }]);
    script.next = [{ status: 200, body: "x".repeat(100) }];
    const r = await guardedFetch("https://a.test/", {}, { maxBytes: 10 });
    await expect(r.text()).rejects.toThrow();
  });
});

describe("guardedFetch (private targets allowed)", () => {
  it("talks to a local http server only when NOOK_CALDAV_ALLOW_PRIVATE=1", async () => {
    const srv = http.createServer((q, s) => {
      if (q.url === "/r") return void s.writeHead(307, { location: "/final" }).end();
      let b = "";
      q.on("data", (c) => (b += c));
      q.on("end", () => s.end(`${q.method} ${q.url} ${b}`));
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    try {
      await expect(guardedFetch(`${base}/`)).rejects.toBeInstanceOf(UrlError);
      process.env.NOOK_CALDAV_ALLOW_PRIVATE = "1";
      const r = await guardedFetch(`${base}/r`, { method: "PROPFIND", body: "<x/>" });
      expect(await r.text()).toBe("PROPFIND /final <x/>");
    } finally {
      srv.close();
    }
  });
});
