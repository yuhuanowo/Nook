import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { open, seal } from "@/lib/calendar/secret";
import { checkPublicUrl } from "@/lib/net/safe-url";

// a student's own gateway is called through the SSRF guard; here the guard hands the request to the same stand-in
// as plain fetch, marked so a test can tell which way a call went
vi.mock("@/lib/net/guarded-fetch", () => ({
  guardedFetch: (url: string, init?: RequestInit) => fetch(url, { ...init, headers: { ...(init?.headers as Record<string, string>), "x-guarded": "1" } }),
}));
import { creds, mask, nookCreds, ownCreds, withCreds, credsEnv } from "./creds";
import { discover, forgetModels, listModels, defaultModel } from "./models";
import { canTakeTurn, knownCost, takeTurn, usageDelta } from "./usage";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  forgetModels();
  (globalThis as { __nookSite?: unknown }).__nookSite = undefined;
});

describe("own keys are sealed", () => {
  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = "test-secret-for-unit-tests-only";
  });
  it("round-trips, and a key sealed for one purpose doesn't open for another", () => {
    const s = seal("sk-ant-secret-1234", "nook-byok");
    expect(s).not.toContain("sk-ant");
    expect(open(s, "nook-byok")).toBe("sk-ant-secret-1234");
    expect(() => open(s)).toThrow(); // the CalDAV key can't read it
    expect(open(seal("caldav-pw"))).toBe("caldav-pw"); // CalDAV's sealing is unchanged
  });
  it("shows only the last four", () => {
    expect(mask("1234")).toBe("••••1234");
    expect(mask(null)).toBe("");
  });
});

describe("the gateway URL guard (SSRF)", () => {
  it("refuses http and private addresses", async () => {
    delete process.env.NOOK_CALDAV_ALLOW_PRIVATE;
    await expect(checkPublicUrl("http://api.example.com", "gateway")).rejects.toMatchObject({ key: "url.httpsOnly.gateway" });
    await expect(checkPublicUrl("https://127.0.0.1/v1", "gateway")).rejects.toMatchObject({ key: "url.private" });
    await expect(checkPublicUrl("https://10.1.2.3", "gateway")).rejects.toMatchObject({ key: "url.private" });
    await expect(checkPublicUrl("https://[::1]", "gateway")).rejects.toMatchObject({ key: "url.private" });
    await expect(checkPublicUrl("https://user:pw@api.example.com", "gateway")).rejects.toMatchObject({ key: "url.credentials" });
  });
  it("allows a local gateway only in development (NOOK_CALDAV_ALLOW_PRIVATE=1)", async () => {
    process.env.NOOK_CALDAV_ALLOW_PRIVATE = "1";
    await expect(checkPublicUrl("http://127.0.0.1:3198", "gateway")).resolves.toBe("http://127.0.0.1:3198/");
  });
});

describe("whose key", () => {
  it("defaults to Nook's; own credentials replace the SDK's env", () => {
    process.env.ANTHROPIC_BASE_URL = "https://gw.nook.test";
    process.env.ANTHROPIC_API_KEY = "nook-key";
    expect(creds()).toMatchObject({ source: "nook", base: "https://gw.nook.test", key: "nook-key" });
    expect(credsEnv()).toEqual({});
    const own = ownCreds("u1", "https://my.gw/", "sk-mine");
    withCreds(own, () => {
      expect(creds().source).toBe("own");
      expect(credsEnv()).toEqual({ ANTHROPIC_BASE_URL: "https://my.gw", ANTHROPIC_API_KEY: "sk-mine", ANTHROPIC_AUTH_TOKEN: undefined });
    });
    expect(own.id).not.toBe(nookCreds().id);
    expect(own.id).not.toContain("sk-mine");
  });

  it("an own key never touches Nook's quota", async () => {
    // no database here: the own-key path must not need one
    await withCreds(ownCreds("u1", "https://my.gw", "k"), async () => {
      await expect(canTakeTurn("u1")).resolves.toEqual({ ok: true });
      await expect(takeTurn("u1")).resolves.toBe(true);
    });
  });

  it("discovers models per key: Nook's list and the student's own are separate", async () => {
    process.env.ANTHROPIC_BASE_URL = "https://gw.nook.test";
    process.env.ANTHROPIC_API_KEY = "nook-key";
    process.env.NOOK_AGENT_MODEL = "qwen4-35b-a3b";
    const calls: { url: string; key: string; guarded: boolean }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const headers = (init?.headers as Record<string, string>) ?? {};
      calls.push({ url, key: String(headers["x-api-key"] ?? ""), guarded: headers["x-guarded"] === "1" });
      const list = url.startsWith("https://gw.nook.test")
        ? [{ id: "qwen4-35b-a3b" }, { id: "gemini-3.5-flash" }]
        : [{ id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5" }, { id: "claude-haiku-5-5" }];
      return Response.json({ data: list });
    });
    const nook = await discover();
    const mine = await withCreds(ownCreds("u1", "https://my.gw", "sk-mine"), async () => {
      const models = await listModels();
      return { models, def: defaultModel() };
    });
    expect(nook?.map((m) => m.id)).toEqual(["qwen4-35b-a3b", "gemini-3.5-flash"]);
    expect(mine.models.map((m) => m.id)).toEqual(["claude-sonnet-5-5", "claude-haiku-5-5"]);
    expect(mine.def).toBe("claude-sonnet-5-5");
    expect(calls).toEqual([
      { url: "https://gw.nook.test/v1/models?limit=1000", key: "nook-key", guarded: false },
      { url: "https://my.gw/v1/models?limit=1000", key: "sk-mine", guarded: true },
    ]);
  });
});

describe("per-turn usage from the SDK's running totals", () => {
  it("records only what this turn added, and starts over after a reset", () => {
    const a = { cost: 0.1, models: { m: { in: 100, out: 10, cost: 0.1 } } };
    const b = { cost: 0.25, models: { m: { in: 250, out: 30, cost: 0.2 }, f: { in: 5, out: 5, cost: 0.05 } } };
    expect(usageDelta(null, a)).toEqual(a);
    const d = usageDelta(a, b);
    expect(d.cost).toBeCloseTo(0.15);
    expect(d.models.m).toEqual({ in: 150, out: 20, cost: expect.closeTo(0.1) });
    expect(d.models.f).toEqual({ in: 5, out: 5, cost: 0.05 });
    expect(usageDelta(b, { cost: 0.02, models: { m: { in: 20, out: 2, cost: 0.02 } } }).cost).toBeCloseTo(0.02);
  });
});

describe("what a model costs", () => {
  it("is known for Claude only: the SDK prices every other model as if it were one", () => {
    expect(knownCost("claude-sonnet-5-5", 0.4)).toBe(0.4);
    expect(knownCost("anthropic/claude-haiku-5-5", 0.1)).toBe(0.1);
    expect(knownCost("qwen4-35b-a3b", 0.66)).toBeNull();
    expect(knownCost("claude-opus-5-5", undefined)).toBeNull();
  });
});
