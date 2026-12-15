import { createHash } from "node:crypto";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { SOUND_IDS } from "@/lib/agent/tool-specs";
import { getServerDb } from "@/lib/db/server";
import { siteSceneFiles, siteScenes } from "@/lib/db/schema";
import { PACK_LIMITS } from "./limits.ts";
import { PackError, parsePackZip, type PackFailure } from "./pack.ts";
import type { SceneDef, SiteSceneWire } from "./schema.ts";

export const fileUrl = (hash: string) => `/api/site-scenes/file/${hash}`;
const HASH = /^[0-9a-f]{64}$/;
export const validHash = (h: string) => HASH.test(h);

type Fail = { ok: false; code: PackFailure | "limit" | "notFound" | "stale"; detail: string };

/* ------------------------------ what everyone reads ------------------------------ */

type Memo = { at: number; value: { version: string; scenes: SiteSceneWire[] } } | null;
/** on globalThis: the admin routes and the public route are separate bundles, and a change must clear what the public one holds */
const g = globalThis as unknown as { __nookSiteScenes?: { memo: Memo } };
const held = (g.__nookSiteScenes ??= { memo: null });
/** the list is on every first load: one query a half minute, not one per visitor */
const TTL = 30_000;
export const forgetPublic = () => {
  held.memo = null;
};

/** The enabled scenes in order, files addressed by hash. Empty without a database or without packs. */
export async function publicScenes(): Promise<{ version: string; scenes: SiteSceneWire[] }> {
  if (held.memo && Date.now() - held.memo.at < TTL) return held.memo.value;
  let scenes: SiteSceneWire[] = [];
  if (process.env.DATABASE_URL) {
    const db = getServerDb();
    const rows = await db.select().from(siteScenes).where(eq(siteScenes.enabled, true)).orderBy(asc(siteScenes.position));
    const files = rows.length
      ? await db
          .select({ sceneId: siteSceneFiles.sceneId, path: siteSceneFiles.path, hash: siteSceneFiles.hash })
          .from(siteSceneFiles)
          .where(
            inArray(
              siteSceneFiles.sceneId,
              rows.map((r) => r.id),
            ),
          )
      : [];
    const hashOf = new Map(files.map((f) => [`${f.sceneId}/${f.path}`, f.hash]));
    scenes = rows.flatMap((r) => {
      const d = r.definition as unknown as SceneDef;
      const url = (p: string) => {
        const h = hashOf.get(`${r.id}/${p}`);
        return h ? fileUrl(h) : null;
      };
      const thumb = url(d.thumb);
      const layers = d.layers.map((l) => ({ ...l, src: url(l.src) }));
      if (!thumb || layers.some((l) => !l.src)) return [];
      return [{ ...d, layers: layers as SiteSceneWire["layers"], thumb, pack: r.packName }];
    });
  }
  const version = createHash("sha1").update(JSON.stringify(scenes)).digest("hex").slice(0, 16);
  held.memo = { at: Date.now(), value: { version, scenes } };
  return held.memo.value;
}

export async function readSiteFile(hash: string): Promise<{ bytes: Buffer } | null> {
  if (!process.env.DATABASE_URL || !validHash(hash)) return null;
  const [row] = await getServerDb().select({ bytes: siteSceneFiles.bytes }).from(siteSceneFiles).where(eq(siteSceneFiles.hash, hash)).limit(1);
  return row ?? null;
}

/* ------------------------------ what the admin changes ------------------------------ */

export interface AdminScene {
  id: string;
  names: { "zh-TW": string; en: string };
  author: string;
  pack: string;
  enabled: boolean;
  position: number;
  size: number;
  thumb: string | null;
  updatedAt: number;
}

export async function adminScenes(): Promise<{ scenes: AdminScene[]; limits: { scenes: number; zipBytes: number } }> {
  const db = getServerDb();
  const rows = await db.select().from(siteScenes).orderBy(asc(siteScenes.position));
  const files = rows.length ? await db.select({ sceneId: siteSceneFiles.sceneId, path: siteSceneFiles.path, hash: siteSceneFiles.hash }).from(siteSceneFiles) : [];
  const hashOf = new Map(files.map((f) => [`${f.sceneId}/${f.path}`, f.hash]));
  const scenes = rows.map((r) => {
    const d = r.definition as unknown as SceneDef;
    const h = hashOf.get(`${r.id}/${d.thumb}`);
    return { id: r.id, names: d.names, author: d.credit.author, pack: r.packName, enabled: r.enabled, position: r.position, size: r.size, thumb: h ? fileUrl(h) : null, updatedAt: r.updatedAt };
  });
  return { scenes, limits: { scenes: PACK_LIMITS.scenesInSite, zipBytes: PACK_LIMITS.zipBytes } };
}

const lock = sql`select pg_advisory_xact_lock(hashtext('site-scenes'))`;

/** Add the pack's scenes, or update those whose id is already here (position and on/off stay as they were). */
export async function importPack(bytes: Uint8Array): Promise<{ ok: true; added: string[]; updated: string[]; pack: string } | Fail> {
  let pack;
  try {
    pack = parsePackZip(bytes, { reserved: new Set(SPRITE_SCENES.map((s) => s.id)), sounds: SOUND_IDS });
  } catch (e) {
    if (e instanceof PackError) return { ok: false, code: e.code, detail: e.detail };
    throw e;
  }
  const db = getServerDb();
  const now = Date.now();
  return db
    .transaction(async (tx) => {
      await tx.execute(lock);
      const have = await tx.select({ id: siteScenes.id, position: siteScenes.position }).from(siteScenes);
      const known = new Set(have.map((h) => h.id));
      const fresh = pack.scenes.filter((s) => !known.has(s.def.id));
      if (have.length + fresh.length > PACK_LIMITS.scenesInSite)
        return { ok: false as const, code: "limit" as const, detail: `${have.length + fresh.length} scenes (at most ${PACK_LIMITS.scenesInSite})` };
      let next = have.reduce((m, h) => Math.max(m, h.position), -1) + 1;
      const added: string[] = [];
      const updated: string[] = [];
      for (const s of pack.scenes) {
        const size = s.files.reduce((n, f) => n + f.bytes.length, 0);
        if (known.has(s.def.id)) {
          await tx
            .update(siteScenes)
            .set({ definition: s.def as unknown as Record<string, unknown>, packName: pack.name, size, updatedAt: now })
            .where(eq(siteScenes.id, s.def.id));
          await tx.delete(siteSceneFiles).where(eq(siteSceneFiles.sceneId, s.def.id));
          updated.push(s.def.id);
        } else {
          await tx
            .insert(siteScenes)
            .values({ id: s.def.id, definition: s.def as unknown as Record<string, unknown>, packName: pack.name, position: next++, enabled: true, size, createdAt: now, updatedAt: now });
          added.push(s.def.id);
        }
        await tx.insert(siteSceneFiles).values(s.files.map((f) => ({ sceneId: s.def.id, path: f.path, hash: f.hash, mime: f.mime, size: f.bytes.length, bytes: Buffer.from(f.bytes) })));
      }
      return { ok: true as const, added, updated, pack: pack.name };
    })
    .finally(forgetPublic);
}

export async function setEnabled(id: string, enabled: boolean): Promise<{ ok: true } | Fail> {
  const r = await getServerDb().update(siteScenes).set({ enabled, updatedAt: Date.now() }).where(eq(siteScenes.id, id)).returning({ id: siteScenes.id });
  forgetPublic();
  return r.length ? { ok: true } : { ok: false, code: "notFound", detail: id };
}

/** `ids` is the whole list in its new order; a list that doesn't match what is stored (someone else changed it) is refused. */
export async function reorder(ids: string[]): Promise<{ ok: true } | Fail> {
  const db = getServerDb();
  return db
    .transaction(async (tx) => {
      await tx.execute(lock);
      const have = await tx.select({ id: siteScenes.id }).from(siteScenes);
      if (have.length !== ids.length || new Set(ids).size !== ids.length || !have.every((h) => ids.includes(h.id))) return { ok: false as const, code: "stale" as const, detail: "the list changed" };
      for (let i = 0; i < ids.length; i++) await tx.update(siteScenes).set({ position: i }).where(eq(siteScenes.id, ids[i]));
      return { ok: true as const };
    })
    .finally(forgetPublic);
}

export async function removeScene(id: string): Promise<{ ok: true } | Fail> {
  const r = await getServerDb().delete(siteScenes).where(eq(siteScenes.id, id)).returning({ id: siteScenes.id });
  forgetPublic();
  return r.length ? { ok: true } : { ok: false, code: "notFound", detail: id };
}
