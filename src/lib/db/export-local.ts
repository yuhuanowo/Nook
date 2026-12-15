import { CACHE_PREFIX, WIPED_LOCAL_KEYS } from "./owner";

/*
 * "Download my data" when signed out: what this device holds, as one JSON file. The tables of the local database
 * (Dexie), and every persisted store listed in owner.ts (the same list the sign-out wipe uses, so a new store is in
 * both or in neither). Linked-service tokens are not included; the cache of fetched values is not either.
 */

const SECRET = /^nook\.spotify\./;

const parse = (raw: string | null): unknown => {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

/** the persisted stores, by key, parsed */
export function localStores(storage: Pick<Storage, "getItem">): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of WIPED_LOCAL_KEYS) {
    if (SECRET.test(k) || k.startsWith(CACHE_PREFIX)) continue;
    const v = storage.getItem(k);
    if (v !== null) out[k] = parse(v);
  }
  return out;
}

export async function localExport(): Promise<{ filename: string; blob: Blob }> {
  const tables: Record<string, unknown[]> = {};
  try {
    const { getDb } = await import("./local");
    const db = getDb();
    for (const t of db.tables) tables[t.name] = await t.toArray();
  } catch {}
  let customScenes: unknown[] = [];
  try {
    const { sceneDb } = await import("@/lib/scenes/local-db");
    customScenes = await sceneDb().meta.toArray();
  } catch {}
  const data = { format: "device-export-1", exportedAt: new Date().toISOString(), database: tables, customScenes, stores: localStores(localStorage) };
  return { filename: `nook-data-device-${new Date().toISOString().slice(0, 10)}.json`, blob: new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }) };
}
