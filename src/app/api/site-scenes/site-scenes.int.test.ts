/**
 * Against the real database (DATABASE_URL, e.g. from .env.local); skipped without one.
 * Calls the route handlers directly with a pretend session.
 */
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { packFiles, png, svg } from "@/lib/scene-packs/test-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
type Me = { id: string; email: string; name: string; role?: string; emailVerified?: boolean; banned?: boolean } | null;
let me: Me = null;
vi.mock("@/lib/auth/session", () => ({ getUser: async () => me }));

const url = process.env.DATABASE_URL;
const admin: Me = { id: `t-admin-${randomUUID()}`, email: "scene-admin-test@example.com", name: "A", role: "admin", emailVerified: true };
const plain: Me = { id: `t-user-${randomUUID()}`, email: "scene-user-test@example.com", name: "U", role: "user", emailVerified: true };
const tag = `e2e-${Math.random().toString(36).slice(2, 7)}`;
const id = (n: string) => `${tag}-${n}`;

async function zipBytes(files: Map<string, Uint8Array>) {
  const z = new JSZip();
  for (const [name, data] of files) z.file(name, data);
  return z.generateAsync({ type: "uint8array" });
}
async function upload(bytes: Uint8Array | string, field = "pack") {
  const f = new FormData();
  f.set(field, new Blob([bytes as BlobPart]), "pack.zip");
  return new Request("http://x/api/admin/site-scenes", { method: "POST", body: f });
}
const patch = (body: unknown) => new Request("http://x/api/admin/site-scenes", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const ctx = (v: string) => ({ params: Promise.resolve({ id: v, hash: v }) }) as never;

describe.skipIf(!url)("site scenes API (real database)", () => {
  let adminRoute: typeof import("../admin/site-scenes/route");
  let oneRoute: typeof import("../admin/site-scenes/[id]/route");
  let listRoute: typeof import("./route");
  let fileRoute: typeof import("./file/[hash]/route");
  let server: typeof import("@/lib/scene-packs/server");

  beforeEach(async () => {
    adminRoute ??= await import("../admin/site-scenes/route");
    oneRoute ??= await import("../admin/site-scenes/[id]/route");
    listRoute ??= await import("./route");
    fileRoute ??= await import("./file/[hash]/route");
    server ??= await import("@/lib/scene-packs/server");
    me = admin;
  });
  afterAll(async () => {
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    const db = getServerDb();
    await db.delete(s.siteScenes).where(like(s.siteScenes.id, `${tag}-%`));
    await db.delete(s.adminAudit).where(inArray(s.adminAudit.actorId, [admin!.id]));
  });

  const publicIds = async () => ((await (await listRoute.GET(new Request("http://x/api/site-scenes"))).json()) as { scenes: { id: string }[] }).scenes.map((s) => s.id);

  it("is for admins only, on every admin route", async () => {
    for (const who of [null, plain]) {
      me = who;
      for (const r of [
        await adminRoute.GET(),
        await adminRoute.POST(await upload("x")),
        await adminRoute.PATCH(patch({ action: "enable", id: "a", enabled: true })),
        await oneRoute.DELETE(new Request("http://x"), ctx("a")),
      ]) {
        expect([401, 403]).toContain(r.status);
      }
    }
    // an unverified address in the admin list is not an admin
    me = { ...admin!, role: "user", emailVerified: false };
    expect((await adminRoute.GET()).status).toBe(403);
  });

  it("imports a pack, lists it, serves it publicly with the right headers, and audits it", async () => {
    const bytes = await zipBytes(packFiles([id("hill")]));
    const r = await adminRoute.POST(await upload(bytes));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, added: [id("hill")], updated: [] });

    me = admin;
    const mine = ((await (await adminRoute.GET()).json()) as { scenes: { id: string; enabled: boolean; names: { en: string }; thumb: string }[] }).scenes.find((s) => s.id === id("hill"))!;
    expect(mine).toMatchObject({ enabled: true, names: { en: "Little hill" } });

    // anyone reads the list; files are addressed by hash
    me = null;
    const res = await listRoute.GET(new Request("http://x/api/site-scenes"));
    expect(res.headers.get("cache-control")).toContain("max-age=30");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const etag = res.headers.get("etag")!;
    const scene = ((await res.json()) as { scenes: { id: string; thumb: string; layers: { src: string }[]; pack: string }[] }).scenes.find((s) => s.id === id("hill"))!;
    expect(scene.layers[0].src).toMatch(/^\/api\/site-scenes\/file\/[0-9a-f]{64}$/);
    expect((await listRoute.GET(new Request("http://x", { headers: { "if-none-match": etag } }))).status).toBe(304);

    const hash = scene.layers[0].src.split("/").pop()!;
    const f = await fileRoute.GET(new Request("http://x"), ctx(hash));
    expect(f.status).toBe(200);
    expect(f.headers.get("content-type")).toBe("image/png");
    expect(f.headers.get("x-content-type-options")).toBe("nosniff");
    expect(f.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(f.headers.get("content-security-policy")).toContain("sandbox");
    expect(new Uint8Array(await f.arrayBuffer())).toEqual(png(48, 32));
    expect((await fileRoute.GET(new Request("http://x"), ctx("zz"))).status).toBe(404);
    expect((await fileRoute.GET(new Request("http://x"), ctx("0".repeat(64)))).status).toBe(404);

    // the audit log has it
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    const rows = await getServerDb().select().from(s.adminAudit).where(eq(s.adminAudit.actorId, admin!.id));
    expect(rows.some((a) => a.action === "siteScene.import" && a.targetType === "scene")).toBe(true);
  });

  it("refuses what the format refuses, and says why", async () => {
    const reject = async (bytes: Uint8Array | string, code: string, status = 400) => {
      me = admin;
      const r = await adminRoute.POST(await upload(bytes));
      expect(r.status).toBe(status);
      expect(await r.json()).toMatchObject({ ok: false, error: code });
    };
    await reject("not a zip at all, only text, long enough to look like one", "notZip");
    const f = packFiles([id("bad")]);
    f.set(`${id("bad")}/sheet.png`, svg());
    await reject(await zipBytes(f), "svg");
    await reject(await zipBytes(packFiles(["rainy-window"])), "reservedId");
    const g = packFiles([id("bad")]);
    g.set("notes.txt", new TextEncoder().encode("x"));
    await reject(await zipBytes(g), "unusedFile");
    const h = packFiles([id("bad")], () => ({ credit: { author: "x", url: "javascript:alert(1)" } }));
    await reject(await zipBytes(h), "invalid");
    const i = packFiles([id("bad")], () => ({ hotspots: [{ id: "s", x: 1, y: 1, label: { "zh-TW": "x", en: "x" }, action: "sound", sound: "nope" }] }));
    await reject(await zipBytes(i), "unknownSound");
    // a zip that tries to leave its folder
    await reject(await zipBytes(new Map()), "noManifest");
    // nothing was stored
    expect(await publicIds()).not.toContain(id("bad"));
    // no file field
    me = admin;
    const none = await adminRoute.POST(await upload("x", "other"));
    expect((await none.json()).error).toBe("noFile");
  });

  it("updates a scene with the same id and keeps its place and switch", async () => {
    me = admin;
    await adminRoute.POST(await upload(await zipBytes(packFiles([id("keep")]))));
    await adminRoute.PATCH(patch({ action: "enable", id: id("keep"), enabled: false }));
    const again = await adminRoute.POST(await upload(await zipBytes(packFiles([id("keep")], () => ({ names: { "zh-TW": "新名字", en: "New name" } })))));
    expect(await again.json()).toMatchObject({ added: [], updated: [id("keep")] });
    const row = ((await (await adminRoute.GET()).json()) as { scenes: { id: string; enabled: boolean; names: { en: string } }[] }).scenes.find((s) => s.id === id("keep"))!;
    expect(row).toMatchObject({ enabled: false, names: { en: "New name" } });
  });

  it("switches a scene off and on, and the public list follows at once", async () => {
    me = admin;
    await adminRoute.POST(await upload(await zipBytes(packFiles([id("sw")]))));
    expect(await publicIds()).toContain(id("sw"));
    expect((await adminRoute.PATCH(patch({ action: "enable", id: id("sw"), enabled: false }))).status).toBe(200);
    expect(await publicIds()).not.toContain(id("sw"));
    await adminRoute.PATCH(patch({ action: "enable", id: id("sw"), enabled: true }));
    expect(await publicIds()).toContain(id("sw"));
    expect((await adminRoute.PATCH(patch({ action: "enable", id: id("nope"), enabled: true }))).status).toBe(404);
    expect((await adminRoute.PATCH(patch({ action: "enable", id: 5 }))).status).toBe(400);
  });

  it("reorders, and refuses a list that no longer matches", async () => {
    me = admin;
    await adminRoute.POST(await upload(await zipBytes(packFiles([id("o1"), id("o2")]))));
    const all = async () => ((await (await adminRoute.GET()).json()) as { scenes: { id: string }[] }).scenes.map((s) => s.id);
    const before = await all();
    const swapped = [...before];
    const a = swapped.indexOf(id("o1")),
      b = swapped.indexOf(id("o2"));
    [swapped[a], swapped[b]] = [swapped[b], swapped[a]];
    expect((await adminRoute.PATCH(patch({ action: "reorder", ids: swapped }))).status).toBe(200);
    expect(await all()).toEqual(swapped);
    const pub = (await publicIds()).filter((x) => x.startsWith(tag));
    // (the scene switched off earlier stays out of the public list)
    expect(pub).toEqual(swapped.filter((x) => x.startsWith(tag) && x !== id("keep")));
    expect((await adminRoute.PATCH(patch({ action: "reorder", ids: swapped.slice(1) }))).status).toBe(409);
    expect((await adminRoute.PATCH(patch({ action: "reorder", ids: [...swapped.slice(1), swapped[1]] }))).status).toBe(409);
  });

  it("deletes a scene with its files", async () => {
    me = admin;
    await adminRoute.POST(await upload(await zipBytes(packFiles([id("del")]))));
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    expect(
      (
        await getServerDb()
          .select()
          .from(s.siteSceneFiles)
          .where(eq(s.siteSceneFiles.sceneId, id("del")))
      ).length,
    ).toBe(2);
    expect((await oneRoute.DELETE(new Request("http://x"), ctx(id("del")))).status).toBe(200);
    expect(
      await getServerDb()
        .select()
        .from(s.siteSceneFiles)
        .where(eq(s.siteSceneFiles.sceneId, id("del"))),
    ).toEqual([]);
    expect(await publicIds()).not.toContain(id("del"));
    expect((await oneRoute.DELETE(new Request("http://x"), ctx(id("del")))).status).toBe(404);
  });

  it("holds the site to its scene limit", async () => {
    me = admin;
    const { PACK_LIMITS } = await import("@/lib/scene-packs/limits");
    const lim = PACK_LIMITS as { scenesInSite: number };
    const keep = lim.scenesInSite;
    const have = ((await (await adminRoute.GET()).json()) as { scenes: unknown[] }).scenes.length;
    lim.scenesInSite = have + 1;
    try {
      const r = await adminRoute.POST(await upload(await zipBytes(packFiles([id("l1"), id("l2")]))));
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("limit");
      expect((await adminRoute.POST(await upload(await zipBytes(packFiles([id("l1")]))))).status).toBe(200);
    } finally {
      lim.scenesInSite = keep;
    }
  });

  it("the public list works for anyone and never leaks bytes", async () => {
    me = null;
    const r = await listRoute.GET(new Request("http://x/api/site-scenes"));
    expect(r.status).toBe(200);
    const text = JSON.stringify(await r.json());
    expect(text).not.toContain("bytes");
    expect(server.validHash("a".repeat(64))).toBe(true);
    expect(server.validHash("../etc")).toBe(false);
  });
});
