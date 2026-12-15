/**
 * Against the real database (DATABASE_URL, e.g. from .env.local); skipped without one.
 * Calls the route handlers directly with a pretend session.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
let me: { id: string } | null = null;
vi.mock("@/lib/auth/session", () => ({ getUser: async () => me }));

const url = process.env.DATABASE_URL;
const png = () => {
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...new Array(13).fill(0), ...u32(0)]);
};
const webp = () =>
  Uint8Array.from(
    [..."RIFF"]
      .map((c) => c.charCodeAt(0))
      .concat(
        [12, 0, 0, 0],
        [..."WEBPVP8 "].map((c) => c.charCodeAt(0)),
        [0, 0, 0, 0],
      ),
  );
const svg = () => new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const meta = (id: string, over: object = {}) => ({ id, name: "Sea", width: 10, height: 10, light: "hsl(200 50% 80%)", brightness: 0.4, createdAt: 1000, updatedAt: 1000, ...over });
/** the body arrives in pieces, as a real upload does */
async function upload(id: string, file: Uint8Array = webp(), thumb: Uint8Array = webp(), over: object = {}) {
  const f = new FormData();
  f.set("meta", JSON.stringify(meta(id, over)));
  f.set("file", new Blob([file as BlobPart]), "x");
  f.set("thumb", new Blob([thumb as BlobPart]), "t");
  const src = new Request("http://x/api/scenes", { method: "POST", body: f });
  const bytes = new Uint8Array(await src.arrayBuffer());
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.slice(at, at + 65536));
      at += 65536;
    },
  });
  return new Request("http://x/api/scenes", { method: "POST", body, duplex: "half", headers: { "content-type": src.headers.get("content-type")! } } as RequestInit);
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

describe.skipIf(!url)("scenes API (real database)", () => {
  const users = [`t-${randomUUID()}`, `t-${randomUUID()}`];
  const [A, B] = users;
  let list: typeof import("./route");
  let one: typeof import("./[id]/route");
  let blob: typeof import("./[id]/blob/route");
  let thumbRoute: typeof import("./[id]/thumbnail/route");

  beforeEach(async () => {
    list ??= await import("./route");
    one ??= await import("./[id]/route");
    blob ??= await import("./[id]/blob/route");
    thumbRoute ??= await import("./[id]/thumbnail/route");
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    const db = getServerDb();
    await db
      .insert(s.user)
      .values(users.map((id) => ({ id, name: id, email: `${id}@example.com` })))
      .onConflictDoNothing();
    await db.delete(s.userScenes).where(inArray(s.userScenes.userId, users));
    me = { id: A };
  });
  afterAll(async () => {
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    await getServerDb().delete(s.user).where(inArray(s.user.id, users));
  });

  it("needs a signed-in person on every route", async () => {
    me = null;
    const id = randomUUID();
    for (const r of [
      await list.GET(),
      await list.POST(await upload(id)),
      await one.PATCH(new Request("http://x", { method: "PATCH", body: "{}" }), ctx(id)),
      await one.DELETE(new Request("http://x"), ctx(id)),
      await blob.GET(new Request("http://x"), ctx(id)),
      await thumbRoute.GET(new Request("http://x"), ctx(id)),
    ]) {
      expect(r.status).toBe(401);
    }
  });

  it("stores a scene and serves its bytes with the sniffed type and the safe headers", async () => {
    const id = randomUUID();
    const r = await list.POST(await upload(id, png()));
    expect(r.status).toBe(201);
    const { scene } = await r.json();
    expect(scene).toMatchObject({ id, mime: "image/png", kind: "image", deleted: false });
    expect(scene.userId).toBeUndefined();
    const f = await blob.GET(new Request("http://x"), ctx(id));
    expect(f.headers.get("content-type")).toBe("image/png");
    expect(f.headers.get("x-content-type-options")).toBe("nosniff");
    expect(f.headers.get("content-security-policy")).toContain("sandbox");
    expect(f.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await f.arrayBuffer())).toEqual(png());
    expect((await thumbRoute.GET(new Request("http://x"), ctx(id))).headers.get("content-type")).toBe("image/webp");
    // the same id again changes nothing
    expect((await list.POST(await upload(id, png()))).status).toBe(200);
    expect((await (await list.GET()).json()).scenes).toHaveLength(1);
  });

  it("sniffs again: a lie about the type, SVG and HTML are refused", async () => {
    expect((await list.POST(await upload(randomUUID(), svg()))).status).toBe(415);
    expect((await (await list.POST(await upload(randomUUID(), svg()))).json()).error).toBe("svg");
    expect((await list.POST(await upload(randomUUID(), new TextEncoder().encode("<html>")))).status).toBe(415);
    // the thumbnail has to be a still picture too
    expect((await list.POST(await upload(randomUUID(), png(), svg()))).status).toBe(415);
  });

  it("keeps people apart: nobody reads, changes or deletes another's scene", async () => {
    const id = randomUUID();
    expect((await list.POST(await upload(id))).status).toBe(201);
    me = { id: B };
    expect((await blob.GET(new Request("http://x"), ctx(id))).status).toBe(404);
    expect((await thumbRoute.GET(new Request("http://x"), ctx(id))).status).toBe(404);
    expect((await one.PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ name: "mine", updatedAt: 9e12 }) }), ctx(id))).status).toBe(404);
    expect((await one.DELETE(new Request("http://x"), ctx(id))).status).toBe(404);
    expect((await (await list.GET()).json()).scenes).toEqual([]);
    // taking the id for yourself is refused, and does not say whose it is
    expect((await list.POST(await upload(id))).status).toBe(409);
    me = { id: A };
    expect((await (await list.GET()).json()).scenes[0]).toMatchObject({ id, name: "Sea", deleted: false });
  });

  it("enforces 30 scenes, 30 MB a file and 200 MB a person", async () => {
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    const db = getServerDb();
    const row = (i: number, size: number) => ({
      id: randomUUID(),
      userId: A,
      name: `s${i}`,
      kind: "image" as const,
      mime: "image/webp",
      thumbMime: "image/webp",
      width: 1,
      height: 1,
      size,
      thumbSize: 0,
      light: "#ffffff",
      brightness: 0.5,
      createdAt: i,
      updatedAt: i,
    });
    // 29 small + room for one more
    await db.insert(s.userScenes).values(Array.from({ length: 29 }, (_, i) => row(i, 10)));
    expect((await list.POST(await upload(randomUUID()))).status).toBe(201);
    const r = await list.POST(await upload(randomUUID()));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toBe("tooMany");
    // a deleted scene frees its place
    const first = (await (await list.GET()).json()).scenes[0];
    expect((await one.DELETE(new Request("http://x"), ctx(first.id))).status).toBe(200);
    expect((await list.POST(await upload(randomUUID()))).status).toBe(201);

    await db.delete(s.userScenes).where(eq(s.userScenes.userId, A));
    // 195 MB used: another 6 MB goes over 200
    await db.insert(s.userScenes).values(Array.from({ length: 3 }, (_, i) => row(i, 65 * 1024 * 1024)));
    const big = new Uint8Array(6 * 1024 * 1024);
    big.set(webp());
    const q = await list.POST(await upload(randomUUID(), big));
    expect(q.status).toBe(413);
    expect((await q.json()).error).toBe("quota");
    // over 30 MB a file
    const huge = new Uint8Array(31 * 1024 * 1024);
    huge.set(webp());
    expect((await list.POST(await upload(randomUUID(), huge))).status).toBe(413);
  });

  it("last writer wins by updatedAt, a future clock is held to now + 1 min, a delete sticks", async () => {
    const id = randomUUID();
    await list.POST(await upload(id));
    const patch = (b: object) => one.PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify(b) }), ctx(id));
    expect((await (await patch({ name: "newer", updatedAt: 2000 })).json()).scene).toMatchObject({ name: "newer", updatedAt: 2000 });
    expect((await (await patch({ name: "older", updatedAt: 1500 })).json()).scene.name).toBe("newer");
    const future = (await (await patch({ dim: 0.5, updatedAt: Date.now() + 3_600_000 })).json()).scene;
    expect(future.dim).toBe(0.5);
    expect(future.updatedAt).toBeLessThanOrEqual(Date.now() + 61_000);
    expect((await patch({ dim: 3, updatedAt: 1 })).status).toBe(400);
    const del = await one.DELETE(new Request("http://x"), ctx(id));
    expect((await del.json()).scene).toMatchObject({ deleted: true });
    // the tombstone is listed, its bytes are gone, an edit cannot bring it back
    expect((await (await list.GET()).json()).scenes[0].deleted).toBe(true);
    expect((await blob.GET(new Request("http://x"), ctx(id))).status).toBe(404);
    expect((await (await patch({ name: "back", updatedAt: Date.now() })).json()).scene).toMatchObject({ deleted: true });
  });

  it("removes everything of a person when they are deleted", async () => {
    const { getServerDb } = await import("@/lib/db/server");
    const s = await import("@/lib/db/schema");
    const id = randomUUID();
    await list.POST(await upload(id));
    await getServerDb().delete(s.user).where(eq(s.user.id, A));
    expect(await getServerDb().select().from(s.userScenes).where(eq(s.userScenes.id, id))).toEqual([]);
    expect(await getServerDb().select().from(s.userSceneBlobs).where(eq(s.userSceneBlobs.sceneId, id))).toEqual([]);
  });
});
