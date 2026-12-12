"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Last-known values for things fetched from a server (your account, weather, calendar
 * events, Spotify profile, friends…), kept in localStorage so the room opens already
 * showing them instead of flashing an empty or "loading" state first; a fresh copy is
 * fetched in the background and replaces it. The room renders only on the client, so
 * the stored value is there on the very first render.
 *
 * Entries belong to whoever is signed in: `clearCache()` drops them on sign-out, except
 * keys starting with "site." (what this site offers, the weather: the same for anyone).
 */
const PREFIX = "nook.cache.";

interface Entry<T> {
  at: number;
  value: T;
}

const memory = new Map<string, Entry<unknown> | null>();
const listeners = new Map<string, Set<() => void>>();
const inflight = new Map<string, Promise<void>>();

function read<T>(key: string): Entry<T> | null {
  if (memory.has(key)) return memory.get(key) as Entry<T> | null;
  let e: Entry<T> | null = null;
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(PREFIX + key);
    e = raw ? (JSON.parse(raw) as Entry<T>) : null;
  } catch {
    e = null;
  }
  memory.set(key, e);
  return e;
}

function emit(key: string) {
  listeners.get(key)?.forEach((f) => f());
}

/** Remember a value (and tell everyone showing it). `undefined` forgets it. */
export function writeCache<T>(key: string, value: T | undefined): void {
  const e = value === undefined ? null : { at: Date.now(), value };
  memory.set(key, e);
  try {
    if (e) localStorage.setItem(PREFIX + key, JSON.stringify(e));
    else localStorage.removeItem(PREFIX + key);
  } catch {
    /* storage full or blocked: the in-memory copy still works */
  }
  emit(key);
}

/** The remembered value, if any. */
export function readCache<T>(key: string): T | undefined {
  return read<T>(key)?.value;
}

/** Forget everything (sign-out), or the entries whose key starts with `prefix`. */
export function clearCache(prefix = ""): void {
  const keys = new Set<string>([...memory.keys()]);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.add(k.slice(PREFIX.length));
    }
  } catch {
    /* ignore */
  }
  for (const k of keys) if (k.startsWith(prefix) && (prefix.startsWith("site.") || !k.startsWith("site."))) writeCache(k, undefined);
}

/**
 * Fetch `key` with `load` unless a copy younger than `maxAge` ms exists (or `force`).
 * Concurrent callers share one request. `load` returning undefined keeps the old copy
 * (a failed request should not blank what is on screen); null is a real answer.
 */
export function refreshCache<T>(key: string, load: () => Promise<T | undefined>, maxAge = 0, force = false): Promise<void> {
  const have = read<T>(key);
  if (!force && have && Date.now() - have.at < maxAge) return Promise.resolve();
  const running = inflight.get(key);
  if (running) return running;
  const p = load()
    .then((v) => {
      if (v !== undefined) writeCache(key, v);
    })
    .catch(() => {})
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

function subscribe(key: string, f: () => void) {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(f);
  return () => set.delete(f);
}

/** Follow a remembered value without fetching it. */
export function useCacheValue<T>(key: string | null): T | undefined {
  const entry = useSyncExternalStore(
    useCallback((f: () => void) => (key ? subscribe(key, f) : () => {}), [key]),
    () => (key ? read<T>(key) : null),
    () => null,
  );
  return entry?.value;
}

export interface CachedOptions {
  /** don't refetch a copy younger than this (ms); default 0 = refetch on every mount */
  maxAge?: number;
  /** refetch this often while shown (ms) */
  every?: number;
}

/**
 * The last-known value of `key` right away, refreshed in the background with `load`.
 * `key` null = nothing to show (e.g. signed out). Returns the value (undefined until
 * one was ever loaded) and a `refresh` that forces a new fetch.
 */
export function useCached<T>(key: string | null, load: () => Promise<T | undefined>, { maxAge = 0, every }: CachedOptions = {}) {
  const value = useCacheValue<T>(key);
  // `load` is usually an inline closure; the key says what it loads
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const refresh = useCallback(() => (key ? refreshCache(key, load, 0, true) : Promise.resolve()), [key]);
  useEffect(() => {
    if (!key) return;
    void refreshCache(key, load, maxAge);
    if (!every) return;
    const id = window.setInterval(() => void refreshCache(key, load, 0, true), every);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, maxAge, every]);
  return { value, refresh };
}
