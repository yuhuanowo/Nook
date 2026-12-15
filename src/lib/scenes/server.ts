import { and, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { userSceneBlobs, userScenes } from "@/lib/db/schema";
import { MAX_FILE_BYTES, MAX_SCENES, MAX_THUMB_BYTES, MAX_TOTAL_BYTES, NAME_MAX } from "./limits";
import { clampUpdatedAt, mergeEdit } from "./merge";
import type { Edit, NewScene } from "./schema";
import { sniffMedia, stripMetadata } from "./sniff";
import type { SceneErrorCode, SceneMeta } from "./types";

type Row = typeof userScenes.$inferSelect;
export type SceneFailure = { ok: false; code: SceneErrorCode | "notFound" | "exists"; status: number };

const fail = (code: SceneFailure["code"], status: number): SceneFailure => ({ ok: false, code, status });
const toMeta = (row: Row): SceneMeta => {
  // the owner is never sent back
  const { userId, ...m } = row;
  void userId;
  return m as SceneMeta;
};
const trimName = (s: string) => Array.from(s.replace(/\s+/g, " ").trim()).slice(0, NAME_MAX).join("");

export async function listScenes(userId: string) {
  const rows = await getServerDb().select().from(userScenes).where(eq(userScenes.userId, userId));
  const scenes = rows.map(toMeta).sort((a, b) => a.createdAt - b.createdAt);
  const live = scenes.filter((s) => !s.deleted);
  return { scenes, used: live.reduce((n, s) => n + s.size + s.thumbSize, 0), count: live.length };
}

/** one person's uploads are applied one at a time, so two at once can't both slip under a limit */
const lock = (userId: string) => sql`select pg_advisory_xact_lock(hashtext(${"scenes:" + userId}))`;

/** Store a new scene. The type is sniffed here again; a thumbnail has to be a still picture. */
export async function createScene(userId: string, input: NewScene, file: Uint8Array, thumb: Uint8Array, now = Date.now()): Promise<{ ok: true; scene: SceneMeta; created: boolean } | SceneFailure> {
  if (file.length === 0 || file.length > MAX_FILE_BYTES) return fail("tooBig", 413);
  if (thumb.length === 0 || thumb.length > MAX_THUMB_BYTES) return fail("tooBig", 413);
  const kind = sniffMedia(file);
  if (!kind.ok) return fail(kind.reason, 415);
  const tkind = sniffMedia(thumb);
  if (!tkind.ok || tkind.kind !== "image" || !["image/webp", "image/png", "image/jpeg"].includes(tkind.mime)) return fail("type", 415);
  const bytes = Buffer.from(stripMetadata(file, kind.mime));
  const db = getServerDb();
  return db.transaction(async (tx) => {
    await tx.execute(lock(userId));
    const [had] = await tx.select().from(userScenes).where(eq(userScenes.id, input.id));
    // someone else's id is not revealed as taken
    if (had && had.userId !== userId) return fail("exists", 409);
    if (had) return had.deleted ? fail("exists", 409) : { ok: true as const, scene: toMeta(had), created: false };
    const mine = await tx
      .select({ size: userScenes.size, thumbSize: userScenes.thumbSize })
      .from(userScenes)
      .where(and(eq(userScenes.userId, userId), eq(userScenes.deleted, false)));
    if (mine.length >= MAX_SCENES) return fail("tooMany", 409);
    if (mine.reduce((n, s) => n + s.size + s.thumbSize, 0) + bytes.length + thumb.length > MAX_TOTAL_BYTES) return fail("quota", 413);
    const [row] = await tx
      .insert(userScenes)
      .values({
        id: input.id,
        userId,
        name: trimName(input.name) || "Scene",
        kind: kind.kind,
        mime: kind.mime,
        thumbMime: tkind.mime,
        width: input.width,
        height: input.height,
        size: bytes.length,
        thumbSize: thumb.length,
        animated: kind.animated,
        light: input.light,
        brightness: input.brightness,
        focusX: input.focusX,
        focusY: input.focusY,
        pixelated: input.pixelated,
        dim: input.dim,
        deleted: false,
        createdAt: Math.min(Math.floor(input.createdAt), now),
        updatedAt: clampUpdatedAt(input.updatedAt, now),
      })
      .returning();
    await tx.insert(userSceneBlobs).values({ sceneId: input.id, bytes, thumb: Buffer.from(thumb) });
    return { ok: true as const, scene: toMeta(row), created: true };
  });
}

/** Last writer wins by updatedAt (never later than the server's clock + 1 min). A deleted scene stays deleted. */
export async function editScene(userId: string, id: string, edit: Edit, now = Date.now()): Promise<{ ok: true; scene: SceneMeta } | SceneFailure> {
  const db = getServerDb();
  return db.transaction(async (tx) => {
    await tx.execute(lock(userId));
    const [row] = await tx
      .select()
      .from(userScenes)
      .where(and(eq(userScenes.id, id), eq(userScenes.userId, userId)));
    if (!row) return fail("notFound", 404);
    const { updatedAt, name, ...rest } = edit;
    const next = mergeEdit(row, { ...rest, ...(name === undefined ? {} : { name: trimName(name) || row.name }), updatedAt }, now);
    if (next === row) return { ok: true as const, scene: toMeta(row) };
    const [saved] = await tx
      .update(userScenes)
      .set({ name: next.name, focusX: next.focusX, focusY: next.focusY, pixelated: next.pixelated, dim: next.dim, updatedAt: next.updatedAt })
      .where(eq(userScenes.id, id))
      .returning();
    return { ok: true as const, scene: toMeta(saved) };
  });
}

/** Soft delete: the row stays as a tombstone so other devices learn of it; the bytes go now. */
export async function deleteScene(userId: string, id: string, now = Date.now()): Promise<{ ok: true; scene: SceneMeta } | SceneFailure> {
  const db = getServerDb();
  return db.transaction(async (tx) => {
    await tx.execute(lock(userId));
    const [row] = await tx
      .select()
      .from(userScenes)
      .where(and(eq(userScenes.id, id), eq(userScenes.userId, userId)));
    if (!row) return fail("notFound", 404);
    if (row.deleted) return { ok: true as const, scene: toMeta(row) };
    await tx.delete(userSceneBlobs).where(eq(userSceneBlobs.sceneId, id));
    const [saved] = await tx
      .update(userScenes)
      .set({ deleted: true, size: 0, thumbSize: 0, updatedAt: Math.max(now, row.updatedAt + 1) })
      .where(eq(userScenes.id, id))
      .returning();
    return { ok: true as const, scene: toMeta(saved) };
  });
}

/** The bytes of one scene (or its thumbnail), with the type sniffed from them rather than any stored claim. */
export async function readBlob(userId: string, id: string, part: "file" | "thumb"): Promise<{ ok: true; bytes: Buffer; mime: string } | SceneFailure> {
  const db = getServerDb();
  const [row] = await db
    .select({ bytes: userSceneBlobs.bytes, thumb: userSceneBlobs.thumb })
    .from(userScenes)
    .innerJoin(userSceneBlobs, eq(userSceneBlobs.sceneId, userScenes.id))
    .where(and(eq(userScenes.id, id), eq(userScenes.userId, userId), eq(userScenes.deleted, false)));
  if (!row) return fail("notFound", 404);
  const bytes = part === "file" ? row.bytes : row.thumb;
  const kind = sniffMedia(bytes);
  if (!kind.ok) return fail("type", 415);
  return { ok: true, bytes, mime: kind.mime };
}
