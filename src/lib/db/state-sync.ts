"use client";

/**
 * Your room follows your account: widgets (where they are, their options and what's in
 * them — notes, habits, cards…), how the room looks, alarms and pinned notes, timer
 * settings, music choices and the scene. Each store is one value on the server
 * (`/api/state`); the newest change wins.
 *
 * - A change here is pushed ~2 s later (with the rest of sync).
 * - A newer value from another device replaces this one.
 * - Signing in on a device that has never synced: if the account already has a value it
 *   is taken; if not, this device's value is uploaded, unless it is still the untouched
 *   default (a fresh browser must never wipe out the room you built elsewhere).
 *
 * Per-device things stay local: the page you're on, volume, what's playing, a running
 * countdown, picture quality, the position GPS found.
 */
import type { StoreApi, UseBoundStore } from "zustand";
import type { StateKey } from "./state-keys";
import { getOwner } from "./owner";

type Obj = Record<string, unknown>;
interface Spec {
  key: StateKey;
  load: () => Promise<UseBoundStore<StoreApi<Obj>>>;
  pick: (s: Obj) => Obj;
  /** how a value from another device goes in (default: merged into the store) */
  apply?: (store: UseBoundStore<StoreApi<Obj>>, v: Obj) => void;
  /** fields a fresh browser picks at random: left out when asking "is this still the default?" */
  random?: string[];
}

const only =
  (...keys: string[]) =>
  (s: Obj) =>
    Object.fromEntries(keys.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
const except =
  (...keys: string[]) =>
  (s: Obj) =>
    Object.fromEntries(Object.entries(s).filter(([k, v]) => typeof v !== "function" && !keys.includes(k)));

const as = <T>(p: Promise<T>) => p as unknown as Promise<UseBoundStore<StoreApi<Obj>>>;

const SPECS: Spec[] = [
  { key: "room", load: () => as(import("@/features/room/store").then((m) => m.useRoomPrefs)), pick: except("mode"), random: ["accent", "name", "lang"] },
  { key: "widgets", load: () => as(import("@/features/widgets/store").then((m) => m.useWidgets)), pick: only("boards", "opts", "data") },
  { key: "alarms", load: () => as(import("@/features/alarms/store").then((m) => m.useAlarms)), pick: only("alarms", "pins") },
  {
    key: "timer",
    load: () => as(import("@/features/timer/store").then((m) => m.useTimer)),
    pick: only("minutes", "roundsBeforeLong", "autoStartBreaks", "autoStartFocus", "mode"),
    // through configure(): an idle timer shows the new length at once
    apply: (store, v) => (store.getState().configure as (c: Obj) => void)(v),
  },
  { key: "music", load: () => as(import("@/engines/music/store").then((m) => m.useMusic)), pick: only("mood", "youtubeStation", "spotifyUrl", "recentLinks") },
  {
    key: "scene",
    load: () => as(import("@/engines/bridge/store").then((m) => m.useBridge)),
    pick: (s) => {
      const loc = s.location as { source?: string } | null | undefined;
      // a city you picked follows you; a position GPS found belongs to that device
      return {
        ...only("sceneId", "style", "syncMode", "locked", "followWeatherSound", "sceneMotion", "scenePerPage", "pageScenes", "sceneShuffle", "chimeVoice")(s),
        ...(loc?.source === "search" ? { location: loc } : {}),
      };
    },
  },
];

const META = "nook.state.meta";
/** per key: when this device's value last changed (0 = never since sync began here) and whether it's waiting to go up */
type Meta = Record<string, { at: number; dirty?: boolean }>;
/** stored as { o: owner, m }: another owner's "what is dirty / how new" must never apply to this account */
const readMeta = (): Meta => {
  try {
    const v = JSON.parse(localStorage.getItem(META) ?? "null") as { o?: string; m?: Meta } | null;
    return v?.o && v.o === getOwner() ? (v.m ?? {}) : {};
  } catch {
    return {};
  }
};
const writeMeta = (m: Meta) => {
  const o = getOwner();
  if (!o) return;
  try {
    localStorage.setItem(META, JSON.stringify({ o, m }));
  } catch {}
};

/** Stores changed here that the account has not received yet. */
export const dirtyStateCount = () => Object.values(readMeta()).filter((v) => v.dirty).length;

interface Live {
  spec: Spec;
  store: UseBoundStore<StoreApi<Obj>>;
  json: string;
}
let live: Live[] | null = null;
let applying = false;
let onChange: (() => void) | null = null;

/** Start watching the stores (once); `changed` is called after a local edit. */
export async function watchState(changed: () => void) {
  onChange = changed;
  if (live) return;
  const list: Live[] = [];
  for (const spec of SPECS) {
    const store = await spec.load();
    const entry: Live = { spec, store, json: JSON.stringify(spec.pick(store.getState())) };
    store.subscribe((s) => {
      const json = JSON.stringify(spec.pick(s));
      if (json === entry.json) return;
      entry.json = json;
      if (applying) return;
      const m = readMeta();
      m[spec.key] = { at: Date.now(), dirty: true };
      writeMeta(m);
      onChange?.();
    });
    list.push(entry);
  }
  live = list;
}

/** One round: push what changed here, take what's newer elsewhere. */
export async function syncState() {
  if (!live) return;
  const meta = readMeta();
  const changes: Record<string, { at: number; value: Obj }> = {};
  for (const l of live) if (meta[l.spec.key]?.dirty) changes[l.spec.key] = { at: meta[l.spec.key].at, value: JSON.parse(l.json) as Obj };
  const res = await fetch("/api/state", Object.keys(changes).length ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changes }) } : {});
  if (!res.ok) throw new Error(`state sync failed: ${res.status}`);
  const { state } = (await res.json()) as { state: Record<string, { at: number; value: Obj }> };

  const next = readMeta(); // edits made while the request was out stay dirty
  const seed: Record<string, { at: number; value: Obj }> = {};
  for (const l of live) {
    const k = l.spec.key;
    const mine = next[k] ?? { at: 0 };
    const remote = state[k];
    if (changes[k] && mine.at === changes[k].at) next[k] = { at: mine.at };
    if (remote && remote.at > mine.at) {
      applying = true;
      try {
        if (l.spec.apply) l.spec.apply(l.store, remote.value);
        else l.store.setState(remote.value);
      } finally {
        applying = false;
      }
      l.json = JSON.stringify(l.spec.pick(l.store.getState()));
      next[k] = { at: remote.at };
    } else if (!remote && !mine.at) {
      // the account has nothing yet: offer this device's room, unless it's the untouched default
      const plain = (o: Obj) => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([f]) => !l.spec.random?.includes(f))));
      if (plain(JSON.parse(l.json) as Obj) !== plain(l.spec.pick(l.store.getInitialState()))) {
        seed[k] = { at: 1, value: JSON.parse(l.json) as Obj };
        next[k] = { at: 1 };
      }
    }
  }
  writeMeta(next);
  if (Object.keys(seed).length) {
    await fetch("/api/state", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changes: seed }) });
  }
}

/** Signed out / another account: the next sign-in here starts fresh. */
export function forgetStateSync() {
  try {
    localStorage.removeItem(META);
  } catch {}
}
