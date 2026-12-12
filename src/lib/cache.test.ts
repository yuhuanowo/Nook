import { beforeEach, describe, expect, it, vi } from "vitest";

// a tiny localStorage for node
class Mem {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

beforeEach(() => {
  vi.resetModules();
  (globalThis as unknown as { localStorage?: Mem }).localStorage = new Mem();
});

describe("cache", () => {
  it("remembers across reloads (a fresh module reads what the last one wrote)", async () => {
    const a = await import("./cache");
    a.writeCache("social", { friends: 2 });
    vi.resetModules();
    const b = await import("./cache");
    expect(b.readCache("social")).toEqual({ friends: 2 });
  });

  it("refresh: skips a young copy, shares one request, keeps the old value when the load fails", async () => {
    const c = await import("./cache");
    const load = vi.fn(async () => 1);
    await Promise.all([c.refreshCache("k", load), c.refreshCache("k", load)]);
    expect(load).toHaveBeenCalledTimes(1);
    await c.refreshCache("k", load, 60_000);
    expect(load).toHaveBeenCalledTimes(1);
    await c.refreshCache("k", async () => undefined, 0, true);
    expect(c.readCache("k")).toBe(1);
    await c.refreshCache(
      "k",
      async () => {
        throw new Error("offline");
      },
      0,
      true,
    );
    expect(c.readCache("k")).toBe(1);
  });

  it("sign-out clears the account's entries but keeps site ones", async () => {
    const c = await import("./cache");
    c.writeCache("social", 1);
    c.writeCache("spotify.me", 2);
    c.writeCache("site.auth-status", 3);
    c.clearCache();
    expect(c.readCache("social")).toBeUndefined();
    expect(c.readCache("spotify.me")).toBeUndefined();
    expect(c.readCache("site.auth-status")).toBe(3);
    c.clearCache("spotify.");
  });
});
