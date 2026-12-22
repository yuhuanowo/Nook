/**
 * Who this device's data belongs to, and the one list of everything that is personal.
 *
 * Signed out: the data lives here (owner absent). Signed in: the account owns it and the device
 * is a cache of it. Signing out, or a different person signing in, wipes it; an expired session
 * does not (the data keeps its owner and stays usable).
 *
 * A new persisted store, key or database MUST be added below; owner.test.ts greps src for
 * names that are missing.
 */

const OWNER_KEY = "nook.owner";
/** set while a wipe runs: other tabs stop writing, then reload when it is removed */
export const WIPING_KEY = "nook.wiping";

/** Personal data kept in localStorage: wiped with the device. */
export const WIPED_LOCAL_KEYS = [
  "nook-room", // look, name (its `lang` is kept, see KEPT)
  "nook-widgets", // boards, notes, flashcards, habits
  "nook-alarms",
  "nook-timer",
  "nook-music",
  "nook-bridge", // scene, location
  "nook.companion.v2", // chat threads and settings
  "nook.companion.nudges",
  "nook.studyReminder", // the plain reminder already said today
  "nook.spotify.tokens",
  "nook.spotify.clientId",
  "nook.spotify.resume",
  "nook.sync.cursor",
  "nook.sync.claimed",
  "nook.state.meta",
  "nook.widgets.hidden-ok",
] as const;
/** Per-user fetched values (src/lib/cache.ts); "nook.cache.site." is the same for anyone and stays. */
export const CACHE_PREFIX = "nook.cache.";
const SITE_CACHE_PREFIX = "nook.cache.site.";
/** sessionStorage keys of an unfinished sign-in */
export const WIPED_SESSION_KEYS = ["nook.spotify.verifier", "nook.lock", "nook.group.started"] as const;
/** IndexedDB databases deleted on wipe ("nook-scenes" holds custom scenes). */
export const WIPED_DATABASES = ["nook", "nook-scenes"] as const;

/** Device-level, not about a person: survive a wipe. */
export const KEPT = [
  "nook-room#lang", // the room's language
  "nook-lang", // cookie behind the page language
  "nook.site.defaults", // first-visit notice already handled
  "nook.site.dismissed",
  "nook.music.tab",
  "nook.spotify.site-client", // this site's Spotify app (the same for everyone)
  "nook-client-id", // anonymous id this browser uses in study rooms
  "nook.lock.guide", // 引導使用模式 how-to already seen on this device
  OWNER_KEY,
  WIPING_KEY,
] as const;

const isDeviceKey = (k: string) => (WIPED_LOCAL_KEYS as readonly string[]).includes(k) || (k.startsWith(CACHE_PREFIX) && !k.startsWith(SITE_CACHE_PREFIX));

export function getOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY) || null;
  } catch {
    return null;
  }
}
export function setOwner(id: string | null) {
  try {
    if (id) localStorage.setItem(OWNER_KEY, id);
    else localStorage.removeItem(OWNER_KEY);
  } catch {}
}

let frozen = false;
const rawSetItem = typeof window === "undefined" || typeof Storage === "undefined" ? null : Storage.prototype.setItem;
/** After a wipe starts (here or in another tab) nothing may write personal data back until the reload. */
function freeze() {
  frozen = true;
}
if (typeof window !== "undefined" && typeof Storage !== "undefined") {
  // zustand's persist writes on any change; a tab that is about to reload must not undo the wipe
  Storage.prototype.setItem = function (k: string, v: string) {
    if (frozen && this === window.localStorage && isDeviceKey(k)) return;
    return rawSetItem!.call(this, k, v);
  };
  window.addEventListener("storage", (e) => {
    if (e.storageArea !== localStorage || e.key !== WIPING_KEY) return;
    if (e.newValue) freeze();
    else if (frozen) location.reload();
  });
}

function deleteDatabase(name: string) {
  return new Promise<void>((resolve) => {
    try {
      const q = indexedDB.deleteDatabase(name);
      q.onsuccess = q.onerror = q.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Remove everything personal from this device (not the KEPT preferences) and set the owner
 * (`null` = anonymous). The caller reloads afterwards so nothing in memory writes it back.
 */
export async function wipeDevice(owner: string | null = null): Promise<void> {
  let lang: { lang: unknown; version: unknown } | null = null;
  try {
    const room = JSON.parse(localStorage.getItem("nook-room") ?? "null") as { state?: { lang?: unknown }; version?: unknown } | null;
    if (room?.state?.lang) lang = { lang: room.state.lang, version: room.version };
  } catch {}
  try {
    localStorage.setItem(WIPING_KEY, String(Date.now()));
  } catch {}
  freeze();
  try {
    // Dexie must let go of the database before it can be deleted
    const { getDb } = await import("./local");
    getDb().close();
  } catch {}
  await Promise.all(WIPED_DATABASES.map(deleteDatabase));
  try {
    for (const k of WIPED_LOCAL_KEYS) localStorage.removeItem(k);
    const all: string[] = [];
    for (let i = 0; i < localStorage.length; i++) all.push(localStorage.key(i)!);
    for (const k of all) if (isDeviceKey(k)) localStorage.removeItem(k);
    for (const k of WIPED_SESSION_KEYS) sessionStorage.removeItem(k);
    if (lang) {
      const v = JSON.stringify({ state: { lang: lang.lang }, version: lang.version });
      if (rawSetItem) rawSetItem.call(localStorage, "nook-room", v);
      else localStorage.setItem("nook-room", v);
    }
  } catch {}
  setOwner(owner);
  try {
    localStorage.removeItem(WIPING_KEY);
  } catch {}
}

let adopting: Promise<"ready" | "reload"> | null = null;
/**
 * `userId` is signed in here: decide what happens to what is on the device.
 *  - same owner: nothing, carry on (an expired session signing back in loses nothing)
 *  - anonymous data: the account claims it (sync does the claiming)
 *  - another person's data: wiped first; the caller reloads, then sync pulls
 */
export function adoptAccount(userId: string): Promise<"ready" | "reload"> {
  return (adopting ??= (async () => {
    const owner = getOwner();
    if (owner === userId) return "ready";
    if (owner === null) {
      // before owners existed: a recorded claim by someone else means the data is theirs
      let claimed: string | null = null;
      try {
        claimed = localStorage.getItem("nook.sync.claimed");
      } catch {}
      if (claimed && claimed !== userId) {
        await wipeDevice(userId);
        return "reload";
      }
      setOwner(userId);
      return "ready";
    }
    await wipeDevice(userId);
    return "reload";
  })().finally(() => (adopting = null)));
}
