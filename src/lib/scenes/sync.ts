"use client";

import { bumpBlobEpoch, forgetBlobUrls, readLocalBlob } from "./blobs";
import { getKv, setKv, withSceneDb } from "./local-db";
import { planSync } from "./merge";
import type { SceneErrorCode, SceneMeta } from "./types";

/** Keep one scene's record on this device; a deleted one also loses its bytes. */
export async function putMeta(m: SceneMeta) {
  await withSceneDb(async (d) => {
    await d.transaction("rw", d.meta, d.blobs, async () => {
      await d.meta.put(m);
      if (m.deleted) await d.blobs.where("id").equals(m.id).delete();
    });
  });
  if (m.deleted) forgetBlobUrls(m.id);
}

export async function wipeLocal() {
  await withSceneDb(async (d) => {
    await d.transaction("rw", d.meta, d.blobs, d.kv, async () => {
      await d.meta.clear();
      await d.blobs.clear();
      await d.kv.clear();
    });
  });
  forgetBlobUrls();
}

type Sent =
  { ok: true; scene: SceneMeta } | { ok: false; code: string; status: number };

async function call(url: string, init: RequestInit): Promise<Sent> {
  const r = await fetch(url, { credentials: "include", ...init });
  const j = (await r.json().catch(() => ({}))) as {
    scene?: SceneMeta;
    error?: string;
  };
  return r.ok && j.scene
    ? { ok: true, scene: j.scene }
    : { ok: false, code: j.error ?? "server", status: r.status };
}

async function upload(m: SceneMeta): Promise<Sent | null> {
  const [full, thumb] = await Promise.all([
    readLocalBlob(m.id, "full"),
    readLocalBlob(m.id, "thumb"),
  ]);
  // the bytes are gone from this device and were never sent: nothing to upload
  if (!full || !thumb) return null;
  const form = new FormData();
  form.set(
    "meta",
    JSON.stringify({
      id: m.id,
      name: m.name,
      width: m.width,
      height: m.height,
      light: m.light,
      brightness: m.brightness,
      focusX: m.focusX,
      focusY: m.focusY,
      pixelated: m.pixelated,
      dim: m.dim,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
    }),
  );
  form.set("file", full, "scene");
  form.set("thumb", thumb, "thumb");
  return call("/api/scenes", { method: "POST", body: form });
}

export interface SyncResult {
  /** scenes that could not be put on the account (kept on this device) */
  unsynced: number;
  issue: SceneErrorCode | null;
}

/**
 * Bring this device and the account level. First sign-in: the scenes made while signed out go up.
 * A different account than the cache belongs to starts clean. Bytes are not downloaded here: they
 * come on demand (the thumbnail first).
 */
export async function runSync(userId: string): Promise<SyncResult> {
  const owner = await getKv("owner");
  if (owner && owner !== userId) await wipeLocal();
  await setKv("owner", userId);

  const res = await fetch("/api/scenes", { credentials: "include" });
  if (!res.ok) throw new Error(`scenes ${res.status}`);
  const remote = ((await res.json()) as { scenes: SceneMeta[] }).scenes;
  const local = await withSceneDb((d) => d.meta.toArray());
  const mine = new Map(local.map((m) => [m.id, m]));
  const theirs = new Map(remote.map((m) => [m.id, m]));
  const out: SyncResult = { unsynced: 0, issue: null };
  // what the account is known to hold, by id → updatedAt: lets sign-out count what has not gone up, even offline
  const onAccount: Record<string, number> = {};
  for (const l of local) {
    const o = theirs.get(l.id);
    if (o && o.updatedAt === l.updatedAt) onAccount[l.id] = o.updatedAt;
  }
  const give = (code: SceneErrorCode) => {
    out.unsynced++;
    out.issue ??= code;
  };

  for (const step of planSync(local, remote)) {
    try {
      const l = mine.get(step.id);
      const r = theirs.get(step.id);
      if (step.do === "adopt" || step.do === "pull") {
        await putMeta(r!);
        onAccount[step.id] = r!.updatedAt;
      } else if (step.do === "upload") {
        const sent = await upload(l!);
        if (!sent) continue;
        if (sent.ok) {
          await putMeta({ ...l!, ...sent.scene });
          onAccount[step.id] = sent.scene.updatedAt;
        } else if (
          sent.code === "tooMany" ||
          sent.code === "quota" ||
          sent.code === "tooBig"
        )
          give(sent.code);
        else give("server");
      } else if (step.do === "push") {
        const sent = l!.deleted
          ? await call(`/api/scenes/${step.id}`, { method: "DELETE" })
          : await call(`/api/scenes/${step.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                name: l!.name,
                focusX: l!.focusX,
                focusY: l!.focusY,
                pixelated: l!.pixelated,
                dim: l!.dim,
                updatedAt: l!.updatedAt,
              }),
            });
        // the server's clock and its merge are the truth: keep what it answers
        if (sent.ok) {
          await putMeta(sent.scene);
          onAccount[step.id] = sent.scene.updatedAt;
        } else if (sent.status !== 404) give("server");
      }
    } catch {
      give("server");
    }
  }
  await setKv("onAccount", JSON.stringify(onAccount)).catch(() => {});
  bumpBlobEpoch();
  return out;
}

/** Scenes (new, edited or deleted here) the account does not have yet: what a sign-out would lose. */
export async function pendingScenes(): Promise<number> {
  try {
    const known = JSON.parse((await getKv("onAccount")) ?? "{}") as Record<
      string,
      number
    >;
    const local = await withSceneDb((d) => d.meta.toArray());
    // a scene deleted before the account ever saw it needs nothing
    return local.filter((m) =>
      known[m.id] === undefined ? !m.deleted : m.updatedAt > known[m.id],
    ).length;
  } catch {
    return 0;
  }
}
