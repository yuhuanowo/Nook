"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { blobKey, withSceneDb, type Part } from "./local-db";

/**
 * The bytes of a scene on this device. If they are not here and the person is signed in, they are
 * fetched from the account once and kept (thumbnail first, the full file when it is wanted).
 */
let signedIn = false;
/** bumped when the account or the sync changes what can be fetched, so a missing picture is tried again */
export const useBlobEpoch = create<{ n: number }>()(() => ({ n: 0 }));
export const bumpBlobEpoch = () => useBlobEpoch.setState((s) => ({ n: s.n + 1 }));
export const setSceneAccount = (on: boolean) => {
  if (signedIn === on) return;
  signedIn = on;
  bumpBlobEpoch();
};

const inflight = new Map<string, Promise<Blob | null>>();
const urls = new Map<string, string>();

const path = (id: string, part: Part) => `/api/scenes/${id}/${part === "full" ? "blob" : "thumbnail"}`;

export async function readLocalBlob(id: string, part: Part): Promise<Blob | null> {
  try {
    return (await withSceneDb((d) => d.blobs.get(blobKey(id, part))))?.blob ?? null;
  } catch {
    return null;
  }
}

export function ensureBlob(id: string, part: Part): Promise<Blob | null> {
  const key = blobKey(id, part);
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = (async () => {
    const here = await readLocalBlob(id, part);
    if (here || !signedIn) return here;
    try {
      const r = await fetch(path(id, part), { credentials: "include" });
      if (!r.ok) return null;
      const blob = await r.blob();
      await withSceneDb((d) => d.blobs.put({ key, id, part, blob })).catch(() => {});
      return blob;
    } catch {
      return null;
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** a URL for the blob; the same one every time so the browser keeps what it decoded */
export function blobUrl(id: string, part: Part, blob: Blob): string {
  const key = blobKey(id, part);
  let u = urls.get(key);
  if (!u) {
    u = URL.createObjectURL(blob);
    urls.set(key, u);
  }
  return u;
}

export function forgetBlobUrls(id?: string) {
  for (const [k, u] of urls) {
    if (!id || k.startsWith(id + "/")) {
      URL.revokeObjectURL(u);
      urls.delete(k);
    }
  }
}

/** A URL for one part of a scene as soon as the bytes are here (null until then, or when they can't be had). */
export function useSceneUrl(id: string | null | undefined, part: Part, enabled = true): string | null {
  const [state, setState] = useState<{ key: string; url: string | null }>({ key: "", url: null });
  const key = id ? blobKey(id, part) : "";
  const epoch = useBlobEpoch((s) => s.n);
  useEffect(() => {
    if (!id || !enabled) return;
    let live = true;
    ensureBlob(id, part).then((b) => live && setState({ key, url: b ? blobUrl(id, part, b) : null }));
    return () => {
      live = false;
    };
  }, [id, part, enabled, key, epoch]);
  return enabled && state.key === key ? state.url : null;
}
