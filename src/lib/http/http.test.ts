import { describe, expect, it } from "vitest";
import { readJson, declaredTooLarge } from "./body";
import { clientIp } from "./client-ip";
import { isCrossSite } from "./origin";

const req = (h: Record<string, string>, extra: RequestInit = {}) => new Request("http://x/", { headers: h, ...extra });

describe("clientIp", () => {
  it("trusts one proxy by default: the last entry, never what the client prepended", () => {
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }), {})).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "198.51.100.4" }), {})).toBe("198.51.100.4");
  });
  it("counts hops from the right", () => {
    expect(clientIp(req({ "x-forwarded-for": "9.9.9.9, 203.0.113.9, 10.0.0.2" }), { NOOK_TRUSTED_PROXY: "2" })).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9" }), { NOOK_TRUSTED_PROXY: "3" })).toBe("203.0.113.9");
  });
  it("ignores the header when no proxy is in front", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4" }), { NOOK_TRUSTED_PROXY: "0" })).toBe("unknown");
  });
  it("handles ports, brackets, junk, and groups IPv6 by /64", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4:5555" }), {})).toBe("1.2.3.4");
    expect(clientIp(req({ "x-forwarded-for": "[2001:db8:1:2:aaaa::1]:80" }), {})).toBe(clientIp(req({ "x-forwarded-for": "2001:db8:1:2:bbbb::2" }), {}));
    expect(clientIp(req({ "x-forwarded-for": "not-an-ip" }), {})).toBe("unknown");
    expect(clientIp(req({}), {})).toBe("unknown");
  });
});

describe("readJson", () => {
  const post = (body: string, h: Record<string, string> = {}) => new Request("http://x/", { method: "POST", body, headers: h });
  it("reads JSON within the cap", async () => {
    expect(await readJson(post('{"a":1}'), 100)).toEqual({ tooLarge: false, data: { a: 1 } });
    expect(await readJson(post("nope"), 100)).toEqual({ tooLarge: false, data: null });
  });
  it("refuses by the declared length, and by the bytes actually read", async () => {
    expect((await readJson(post("{}", { "content-length": "999999" }), 100)).tooLarge).toBe(true);
    expect((await readJson(post(JSON.stringify({ a: "x".repeat(500) })), 100)).tooLarge).toBe(true);
    expect(declaredTooLarge(post("{}", { "content-length": "999999" }), 100)).toBe(true);
  });
});

describe("isCrossSite", () => {
  const p = (h: Record<string, string>, method = "POST") => ({ method, headers: new Headers(h) });
  const env = { BETTER_AUTH_URL: "https://nook.example.com" };
  it("lets same-origin through, whatever host the browser used", () => {
    expect(isCrossSite(p({ cookie: "a=b", origin: "http://localhost:3000", host: "localhost:3000" }), {})).toBe(false);
    expect(isCrossSite(p({ cookie: "a=b", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" }), {})).toBe(false);
    expect(isCrossSite(p({ cookie: "a=b", origin: "http://192.168.1.20:3000", host: "192.168.1.20:3000" }), {})).toBe(false);
  });
  it("works behind a proxy that rewrites Host", () => {
    expect(isCrossSite(p({ cookie: "a=b", origin: "https://nook.example.com", host: "web:3000" }), env)).toBe(false);
    expect(isCrossSite(p({ cookie: "a=b", origin: "https://other.example.com", host: "web:3000", "x-forwarded-host": "other.example.com" }), env)).toBe(false);
  });
  it("refuses another site, a null origin, and a cross-site request with no Origin", () => {
    expect(isCrossSite(p({ cookie: "a=b", origin: "https://evil.example", host: "nook.example.com" }), env)).toBe(true);
    expect(isCrossSite(p({ cookie: "a=b", origin: "null", host: "nook.example.com" }), env)).toBe(true);
    expect(isCrossSite(p({ cookie: "a=b", "sec-fetch-site": "cross-site", host: "nook.example.com" }), env)).toBe(true);
  });
  it("only cares about cookie-carrying requests that change things", () => {
    expect(isCrossSite(p({ cookie: "a=b", origin: "https://evil.example", host: "nook.example.com" }, "GET"), env)).toBe(false);
    expect(isCrossSite(p({ origin: "https://evil.example", host: "nook.example.com" }), env)).toBe(false);
    expect(isCrossSite(p({ cookie: "a=b", host: "nook.example.com" }), env)).toBe(false);
  });
});
