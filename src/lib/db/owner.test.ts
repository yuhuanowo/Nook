import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
const g = globalThis as unknown as { localStorage: Mem; sessionStorage: Mem };

beforeEach(() => {
  vi.resetModules();
  g.localStorage = new Mem();
  g.sessionStorage = new Mem();
});

const put = (k: string, v: unknown) => g.localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));

describe("owner", () => {
  it("wipes personal data, keeps device preferences and the room language", async () => {
    const o = await import("./owner");
    put("nook-widgets", { state: { data: "secret note" } });
    put("nook.companion.v2", { state: { threads: [1] } });
    put("nook.spotify.tokens", "t");
    put("nook.cache.account.linked", "x");
    put("nook.cache.site.weather", "w");
    put("nook-room", { state: { lang: "en", name: "A" }, version: 7 });
    put("nook.site.dismissed", "n1");
    g.sessionStorage.setItem("nook.spotify.verifier", "v");
    o.setOwner("a");
    await o.wipeDevice(null);
    expect(g.localStorage.getItem("nook-widgets")).toBeNull();
    expect(g.localStorage.getItem("nook.companion.v2")).toBeNull();
    expect(g.localStorage.getItem("nook.spotify.tokens")).toBeNull();
    expect(g.localStorage.getItem("nook.cache.account.linked")).toBeNull();
    expect(g.sessionStorage.getItem("nook.spotify.verifier")).toBeNull();
    expect(g.localStorage.getItem("nook.cache.site.weather")).toBe("w");
    expect(g.localStorage.getItem("nook.site.dismissed")).toBe("n1");
    expect(JSON.parse(g.localStorage.getItem("nook-room")!)).toEqual({ state: { lang: "en" }, version: 7 });
    expect(o.getOwner()).toBeNull();
    expect(g.localStorage.getItem(o.WIPING_KEY)).toBeNull();
  });

  it("anonymous data is claimed by the account (no wipe)", async () => {
    const o = await import("./owner");
    put("nook-widgets", { state: {} });
    expect(await o.adoptAccount("a")).toBe("ready");
    expect(o.getOwner()).toBe("a");
    expect(g.localStorage.getItem("nook-widgets")).not.toBeNull();
  });

  it("the same user again keeps everything (expired session)", async () => {
    const o = await import("./owner");
    o.setOwner("a");
    put("nook-widgets", { state: {} });
    put("nook.sync.cursor", { o: "a", n: 5 });
    expect(await o.adoptAccount("a")).toBe("ready");
    expect(g.localStorage.getItem("nook-widgets")).not.toBeNull();
    expect(g.localStorage.getItem("nook.sync.cursor")).not.toBeNull();
  });

  it("a different user wipes first and becomes the owner", async () => {
    const o = await import("./owner");
    o.setOwner("a");
    put("nook-widgets", { state: {} });
    expect(await o.adoptAccount("b")).toBe("reload");
    expect(g.localStorage.getItem("nook-widgets")).toBeNull();
    expect(o.getOwner()).toBe("b");
  });

  it("data from before owners existed, claimed by someone else, is wiped", async () => {
    const o = await import("./owner");
    put("nook.sync.claimed", "a");
    put("nook-widgets", { state: {} });
    expect(await o.adoptAccount("b")).toBe("reload");
    expect(g.localStorage.getItem("nook-widgets")).toBeNull();
  });

  it("sync cursor and state meta of another owner read as empty", async () => {
    const o = await import("./owner");
    o.setOwner("b");
    put("nook.state.meta", { o: "a", m: { widgets: { at: 9, dirty: true } } });
    const s = await import("./state-sync");
    expect(s.dirtyStateCount()).toBe(0);
    put("nook.state.meta", { o: "b", m: { widgets: { at: 9, dirty: true } } });
    expect(s.dirtyStateCount()).toBe(1);
  });
});

/** Every persisted name in src must be on the owner's list, so a new store cannot be forgotten by sign-out. */
describe("persisted names are all listed", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
    });
  it("localStorage keys, store names and databases", async () => {
    const o = await import("./owner");
    const known = new Set<string>([...o.WIPED_LOCAL_KEYS, ...o.WIPED_SESSION_KEYS, ...o.WIPED_DATABASES, ...o.KEPT.map((k) => k.split("#")[0])]);
    const missing: string[] = [];
    for (const file of walk(join(__dirname, "../.."))) {
      if (file.endsWith("db/owner.ts") || file.endsWith("lib/cache.ts")) continue;
      const src = readFileSync(file, "utf8");
      if (!/localStorage|sessionStorage|persist\(|indexedDB|new Dexie|extends Dexie/.test(src)) continue;
      for (const m of src.matchAll(/["'`](nook[-.][\w.-]+|nook)["'`]/g)) {
        // CSS/DOM names that share the prefix are not storage
        if (/^nook-(hours|colon|media|panel|companion|alarm|nudge|secs|roll|digit|hand|dial|bead|widget|stage|swap)/.test(m[1])) continue;
        if (!known.has(m[1])) missing.push(`${file.split("/src/")[1]}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
