"use client";

import { uuid } from "@/lib/uuid";
import { create } from "zustand";
import type { GroupRun, Reaction, RoomAction, RoomSnapshot } from "@/lib/rooms/protocol";

/** Stable anonymous id for this browser (no account needed to study together). */
export function clientId() {
  const KEY = "nook-client-id";
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = uuid().replace(/-/g, "").slice(0, 20);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return ((globalThis as { __nookId?: string }).__nookId ??= uuid().replace(/-/g, "").slice(0, 20));
  }
}

interface LiveState {
  code: string | null;
  room: RoomSnapshot | null;
  /** this browser's public handle in the room (the server tells us when we join; RoomMember.id is a handle, not the secret client id) */
  me: string | null;
  connected: boolean;
  /** serverNow − Date.now(), so members' timers show right on this clock */
  skew: number;
  cheers: { n: number; name: string } | null;
  /** someone reacted to me (n counts, so the same one twice still shows) */
  reaction: { n: number; name: string; kind: Reaction } | null;
  /** a group focus someone else started that I haven't joined (once per group) */
  invite: GroupRun | null;
  /** a group focus just ended */
  groupDone: { n: number; minutes: number; names: string[]; mine: boolean } | null;
  set: (p: Partial<Omit<LiveState, "set">>) => void;
}

export const useRoomLive = create<LiveState>()((set) => ({
  code: null,
  room: null,
  me: null,
  connected: false,
  skew: 0,
  cheers: null,
  reaction: null,
  invite: null,
  groupDone: null,
  set: (p) => set(p),
}));

type Body = RoomAction extends infer A ? (A extends { id: string } ? Omit<A, "id"> : never) : never;

/** Send one action and hear why it was refused: `{ ok: false, error }` (the hub's code, or "offline" / "no-room"). */
export async function sendRoomFor(action: Body): Promise<{ ok: true } | { ok: false; error: string }> {
  const code = useRoomLive.getState().code;
  if (!code) return { ok: false, error: "no-room" };
  try {
    const r = await fetch(`/api/rooms/${code}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...action, id: clientId() }) });
    if (r.ok) return { ok: true };
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: j.error ?? "failed" };
  } catch {
    return { ok: false, error: "offline" };
  }
}

/** Send one action to the current room. Resolves false when not in a room or rejected. */
export async function sendRoom(action: Body): Promise<boolean> {
  const code = useRoomLive.getState().code;
  if (!code) return false;
  try {
    const r = await fetch(`/api/rooms/${code}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...action, id: clientId() }),
      keepalive: action.type === "leave",
    });
    return r.ok;
  } catch {
    return false;
  }
}
