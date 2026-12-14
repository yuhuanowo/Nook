/**
 * This device's copy of the scenes: a Dexie database of its own ("nook-scenes"), apart from the app's
 * main one so wiping or migrating either never touches the other. Metadata and bytes live in
 * separate tables, so listing never reads a picture.
 */
import Dexie, { type Table } from "dexie";
import type { SceneMeta } from "./types";

export type Part = "full" | "thumb";
export interface BlobRow {
  key: string;
  id: string;
  part: Part;
  blob: Blob;
}
export interface KvRow {
  key: string;
  value: string;
}

export class SceneDB extends Dexie {
  meta!: Table<SceneMeta, string>;
  blobs!: Table<BlobRow, string>;
  kv!: Table<KvRow, string>;
  constructor() {
    super("nook-scenes");
    this.version(1).stores({ meta: "id, updatedAt, deleted", blobs: "key, id", kv: "key" });
  }
}

export const blobKey = (id: string, part: Part) => `${id}/${part}`;

let db: SceneDB | null = null;
const resetListeners = new Set<() => void>();
/** told when the database was closed from outside (the sign-out wipe deletes it) */
export const onSceneDbReset = (fn: () => void) => {
  resetListeners.add(fn);
  return () => void resetListeners.delete(fn);
};

/** The open database; a new one (empty, clean) if the last was closed or deleted under us. */
export function sceneDb(): SceneDB {
  if (db && !db.hasBeenClosed()) return db;
  const fresh = new SceneDB();
  fresh.on("close", () => {
    if (db === fresh) db = null;
    resetListeners.forEach((f) => f());
  });
  db = fresh;
  return fresh;
}

/** Run something against the database; if it vanished mid-way, reopen it once and run it again. */
export async function withSceneDb<T>(fn: (d: SceneDB) => Promise<T>): Promise<T> {
  try {
    return await fn(sceneDb());
  } catch (e) {
    if (e instanceof Dexie.DatabaseClosedError || (e as { name?: string })?.name === "DatabaseClosedError") return fn(sceneDb());
    throw e;
  }
}

export async function getKv(key: string): Promise<string | null> {
  return withSceneDb(async (d) => (await d.kv.get(key))?.value ?? null);
}
export async function setKv(key: string, value: string | null) {
  await withSceneDb(async (d) => {
    if (value === null) await d.kv.delete(key);
    else await d.kv.put({ key, value });
  });
}
