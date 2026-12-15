"use client";

import { create } from "zustand";
import { useSessionUser } from "@/lib/auth/session-client";
import { setSceneAccount, forgetBlobUrls } from "./blobs";
import { tidyName, clamp01 } from "./geometry";
import { MAX_SCENES, MAX_TOTAL_BYTES } from "./limits";
import { blobKey, onSceneDbReset, withSceneDb } from "./local-db";
import { totalBytes } from "./merge";
import { prepareScene } from "./process";
import { setCustomNames } from "./registry";
import { putMeta, runSync } from "./sync";
import type { SceneEdit, SceneErrorCode, SceneMeta } from "./types";

type AddResult = { name: string; ok: true; id: string } | { name: string; ok: false; code: SceneErrorCode };

interface State {
  /** the scenes that exist (deleted ones are not here) */
  scenes: SceneMeta[];
  /** ids deleted on this device or another: a scene chosen by one of these is gone for good */
  gone: Set<string>;
  /** the device's copy has been read */
  ready: boolean;
  /** a round with the account has finished this visit (so "not here" means "doesn't exist") */
  synced: boolean;
  syncing: boolean;
  /** scenes that could not be put on the account, and why */
  unsynced: number;
  issue: SceneErrorCode | null;
  load: () => Promise<void>;
  add: (files: File[]) => Promise<AddResult[]>;
  edit: (id: string, edit: SceneEdit) => void;
  remove: (id: string) => Promise<void>;
  sync: () => Promise<void>;
}

const initial = { scenes: [] as SceneMeta[], gone: new Set<string>(), ready: false, synced: false, syncing: false, unsynced: 0, issue: null as SceneErrorCode | null };

const publish = (scenes: SceneMeta[]) => setCustomNames(scenes);
const live = (all: SceneMeta[]) => all.filter((m) => !m.deleted).sort((a, b) => a.createdAt - b.createdAt);
const userId = () => useSessionUser.getState().user?.id ?? null;

const pending = new Map<string, ReturnType<typeof setTimeout>>();
let syncing: Promise<void> | null = null;

export const useScenes = create<State>()((set, get) => {
  const apply = (all: SceneMeta[]) => {
    const scenes = live(all);
    publish(scenes);
    set({ scenes, gone: new Set(all.filter((m) => m.deleted).map((m) => m.id)), ready: true });
  };

  return {
    ...initial,

    async load() {
      try {
        apply(await withSceneDb((d) => d.meta.toArray()));
      } catch {
        // no storage at all (private mode, blocked): scenes simply aren't available
        set({ ready: true });
      }
    },

    async add(files) {
      const results: AddResult[] = [];
      for (const file of files) {
        const name = file.name;
        const now = get().scenes;
        if (now.length >= MAX_SCENES) {
          results.push({ name, ok: false, code: "tooMany" });
          continue;
        }
        const p = await prepareScene(file);
        if (!p.ok) {
          results.push({ name, ok: false, code: p.code });
          continue;
        }
        if (totalBytes(get().scenes) + p.meta.size + p.meta.thumbSize > MAX_TOTAL_BYTES) {
          results.push({ name, ok: false, code: "quota" });
          continue;
        }
        try {
          await withSceneDb(async (d) => {
            await d.transaction("rw", d.meta, d.blobs, async () => {
              await d.meta.put(p.meta);
              await d.blobs.bulkPut([
                { key: blobKey(p.meta.id, "full"), id: p.meta.id, part: "full", blob: p.full },
                { key: blobKey(p.meta.id, "thumb"), id: p.meta.id, part: "thumb", blob: p.thumb },
              ]);
            });
          });
        } catch {
          results.push({ name, ok: false, code: "storage" });
          continue;
        }
        const scenes = live([...get().scenes, p.meta]);
        publish(scenes);
        set({ scenes });
        results.push({ name, ok: true, id: p.meta.id });
      }
      if (results.some((r) => r.ok) && userId()) void get().sync();
      return results;
    },

    edit(id, edit) {
      const cur = get().scenes.find((m) => m.id === id);
      if (!cur) return;
      const next: SceneMeta = {
        ...cur,
        ...(edit.name === undefined ? {} : { name: tidyName(edit.name) || cur.name }),
        ...(edit.focusX === undefined ? {} : { focusX: clamp01(edit.focusX) }),
        ...(edit.focusY === undefined ? {} : { focusY: clamp01(edit.focusY) }),
        ...(edit.pixelated === undefined ? {} : { pixelated: edit.pixelated }),
        ...(edit.dim === undefined ? {} : { dim: clamp01(edit.dim) }),
        // later than any copy anywhere else, so this edit wins
        updatedAt: Math.max(Date.now(), cur.updatedAt + 1),
      };
      const scenes = get().scenes.map((m) => (m.id === id ? next : m));
      publish(scenes);
      set({ scenes });
      // written now (a small row, and IndexedDB keeps the order), so a reload or a closed tab right
      // after an edit keeps it; a drag or a slider makes many edits: one sync round when it settles
      void putMeta(next).catch((e) => console.warn("[nook] could not save the scene edit on this device:", e));
      clearTimeout(pending.get(id));
      pending.set(
        id,
        setTimeout(() => {
          pending.delete(id);
          if (userId()) void get().sync();
        }, 400),
      );
    },

    async remove(id) {
      const cur = get().scenes.find((m) => m.id === id);
      if (!cur) return;
      clearTimeout(pending.get(id));
      pending.delete(id);
      const gone: SceneMeta = { ...cur, deleted: true, updatedAt: Math.max(Date.now(), cur.updatedAt + 1) };
      await putMeta(gone).catch((e) => console.warn("[nook] could not mark the scene deleted on this device:", e));
      forgetBlobUrls(id);
      const scenes = get().scenes.filter((m) => m.id !== id);
      publish(scenes);
      set({ scenes, gone: new Set([...get().gone, id]) });
      if (userId()) void get().sync();
    },

    sync() {
      const uid = userId();
      if (!uid) return Promise.resolve();
      if (syncing) return syncing;
      set({ syncing: true });
      syncing = (async () => {
        try {
          const r = await runSync(uid);
          await get().load();
          set({ synced: true, unsynced: r.unsynced, issue: r.issue });
        } catch {
          // offline or the server is away: the device's copy keeps working, the next round tries again
        } finally {
          set({ syncing: false });
          syncing = null;
        }
      })();
      return syncing;
    },
  };
});

if (typeof window !== "undefined") {
  const reset = () => {
    for (const t of pending.values()) clearTimeout(t);
    pending.clear();
    forgetBlobUrls();
    useScenes.setState({ ...initial, gone: new Set() });
    publish([]);
    void useScenes.getState().load();
  };
  // another account on this device, or the sign-out wipe took the database away: start from what is really there
  window.addEventListener("nook:account-changed", () => {
    setSceneAccount(!!userId());
    reset();
  });
  onSceneDbReset(() => {
    if (useScenes.getState().ready) reset();
  });
}
