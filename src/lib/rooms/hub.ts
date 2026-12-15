import { createHmac, randomBytes } from "node:crypto";
import type { Phase, RoomAction, RoomEvent, RoomMember, RoomSnapshot, RoomTimer } from "./protocol";

/**
 * In-memory room hub. One Next instance (Dokploy single container) holds every
 * live room; rooms are ephemeral and vanish a while after the last member
 * leaves. To scale out, swap `emit` for Postgres LISTEN/NOTIFY.
 */

const STALE_MS = 45_000; // a member who missed 3 heartbeats is gone
const EMPTY_TTL_MS = 10 * 60_000; // keep an empty room's timer around briefly
const MAX_MEMBERS = 50;
const MAX_ROOMS = 2_000;
/** streams per room and in all: each holds a connection open */
const MAX_LISTENERS = 120;
const MAX_LISTENERS_ALL = 4_000;

type Listener = (e: RoomEvent) => void;

interface Room {
  code: string;
  sceneId: string;
  hostId: string;
  members: Map<string, RoomMember & { lastSeen: number; session: string }>;
  timer: RoomTimer;
  listeners: Set<Listener>;
  emptySince: number | null;
}

const g = globalThis as unknown as { __nookRooms?: Map<string, Room>; __nookSweep?: ReturnType<typeof setInterval>; __nookHandleKey?: Buffer };
const rooms = (g.__nookRooms ??= new Map());

/*
 * A client's id is its secret: whoever has it can act as that member (and as the host). Others only ever see a handle,
 * a keyed hash of it that can't be turned back into the id.
 */
const handleKey = (g.__nookHandleKey ??= randomBytes(32));
const handleOf = (code: string, id: string) => createHmac("sha256", handleKey).update(`${code}\n${id}`).digest("base64url").slice(0, 16);

const ms = (m: number) => Math.round(m * 60_000);
const DEFAULT_MIN: Record<Phase, number> = { focus: 25, short: 5, long: 15 };

function freshTimer(phase: Phase = "focus", minutes = DEFAULT_MIN, round = 0): RoomTimer {
  return { phase, status: "idle", endsAt: null, remainingMs: ms(minutes[phase]), minutes, round };
}

function snapshot(r: Room): RoomSnapshot {
  // never send a phase that has already run out: roll it first
  settle(r);
  return {
    code: r.code,
    sceneId: r.sceneId,
    hostId: r.hostId ? handleOf(r.code, r.hostId) : "",
    members: [...r.members.values()].map(({ lastSeen: _l, session: _s, id, ...m }) => ({ ...m, id: handleOf(r.code, id) })),
    timer: r.timer,
    serverNow: Date.now(),
  };
}

function emit(r: Room, e: RoomEvent) {
  for (const l of r.listeners) {
    try {
      l(e);
    } catch {
      r.listeners.delete(l);
    }
  }
}
const broadcast = (r: Room) => emit(r, { type: "snapshot", room: snapshot(r) });

/** Advance the shared timer if its phase ended (lazy; also run by the sweeper). */
function settle(r: Room, now = Date.now()) {
  const t = r.timer;
  if (t.status !== "running" || !t.endsAt || now < t.endsAt) return false;
  let phase: Phase = "focus";
  let round = t.round;
  if (t.phase === "focus") {
    round = t.round + 1;
    phase = round % 4 === 0 ? "long" : "short";
  }
  // breaks start on their own; the next focus waits for someone to press start
  const next = freshTimer(phase, t.minutes, round);
  if (phase !== "focus") {
    next.status = "running";
    next.endsAt = t.endsAt + next.remainingMs;
  }
  r.timer = next;
  return true;
}

export function getRoom(code: string) {
  return rooms.get(code) ?? null;
}

export function ensureRoom(code: string, sceneId = "rainy-window") {
  let r = rooms.get(code);
  if (!r) {
    if (rooms.size >= MAX_ROOMS) throw new Error("rooms-full");
    r = { code, sceneId, hostId: "", members: new Map(), timer: freshTimer(), listeners: new Set(), emptySince: Date.now() };
    rooms.set(code, r);
  }
  return r;
}

/** Can one more stream open on this room (without making it)? */
export const canListen = (code: string) => (rooms.get(code)?.listeners.size ?? 0) < MAX_LISTENERS && listenerCount() < MAX_LISTENERS_ALL;

const listenerCount = () => [...rooms.values()].reduce((n, r) => n + r.listeners.size, 0);

export function subscribe(code: string, l: Listener) {
  const r = ensureRoom(code);
  if (r.listeners.size >= MAX_LISTENERS || listenerCount() >= MAX_LISTENERS_ALL) throw new Error("rooms-full");
  settle(r);
  r.listeners.add(l);
  l({ type: "snapshot", room: snapshot(r) });
  return () => void r.listeners.delete(l);
}

export function apply(code: string, a: RoomAction): { ok: true; handle?: string } | { ok: false; error: string } {
  const r = a.type === "join" ? ensureRoom(code, a.sceneId) : rooms.get(code);
  if (!r) return { ok: false, error: "no-room" };
  const now = Date.now();
  settle(r, now);
  const me = r.members.get(a.id);

  switch (a.type) {
    case "join": {
      if (!me && r.members.size >= MAX_MEMBERS) return { ok: false, error: "room-full" };
      r.members.set(a.id, { id: a.id, session: a.session, name: a.name, state: me?.state ?? "idle", focusedMs: me?.focusedMs ?? 0, joinedAt: me?.joinedAt ?? now, lastSeen: now });
      if (!r.hostId || !r.members.has(r.hostId)) r.hostId = a.id;
      // an empty room that hasn't started takes the lengths of whoever opens it
      if (r.members.size === 1 && a.minutes && r.timer.status === "idle" && r.timer.round === 0) r.timer = freshTimer(r.timer.phase, a.minutes, 0);
      r.emptySince = null;
      broadcast(r);
      return { ok: true, handle: handleOf(r.code, a.id) };
    }
    case "heartbeat":
      if (!me) return { ok: false, error: "not-member" };
      me.lastSeen = now;
      if (me.state === a.state && Math.abs(me.focusedMs - a.focusedMs) < 60_000) return { ok: true }; // nothing worth a broadcast
      me.state = a.state;
      me.focusedMs = a.focusedMs;
      break;
    case "leave":
      // a leave from an older connection of this browser (sent on unmount, delivered after the re-join) is stale
      if (!me || me.session !== a.session) return { ok: true };
      r.members.delete(a.id);
      onMemberGone(r, a.id, now);
      break;
    case "rename":
      if (!me) return { ok: false, error: "not-member" };
      me.name = a.name;
      break;
    case "cheer":
      if (!me) return { ok: false, error: "not-member" };
      emit(r, { type: "cheer", from: handleOf(r.code, a.id), name: me.name });
      return { ok: true };
    case "scene":
      if (!me) return { ok: false, error: "not-member" };
      // the host sets the room's place; members may look elsewhere on their own screen
      if (a.id !== r.hostId) return { ok: false, error: "host-only" };
      r.sceneId = a.sceneId;
      break;
    case "phase":
      if (!me) return { ok: false, error: "not-member" };
      r.timer = freshTimer(a.phase, r.timer.minutes, r.timer.round);
      break;
    case "timer": {
      if (!me) return { ok: false, error: "not-member" };
      const t = r.timer;
      if (a.op === "start" && t.status !== "running") r.timer = { ...t, status: "running", endsAt: now + t.remainingMs };
      if (a.op === "pause" && t.status === "running" && t.endsAt) r.timer = { ...t, status: "paused", remainingMs: Math.max(0, t.endsAt - now), endsAt: null };
      if (a.op === "reset") r.timer = freshTimer(t.phase, t.minutes, t.round);
      if (a.op === "skip") {
        r.timer = { ...t, status: "running", endsAt: now };
        settle(r, now);
        if (t.phase !== "focus") r.timer = freshTimer("focus", t.minutes, r.timer.round);
      }
      break;
    }
  }
  if (me) me.lastSeen = now;
  broadcast(r);
  return { ok: true };
}

function onMemberGone(r: Room, id: string, now: number) {
  if (r.hostId === id) r.hostId = r.members.keys().next().value ?? "";
  if (r.members.size === 0) r.emptySince = now;
}

/** Drop stale members, roll finished phases, forget long-empty rooms. */
function sweep() {
  const now = Date.now();
  for (const r of rooms.values()) {
    let changed = settle(r, now);
    for (const [id, m] of r.members) {
      if (now - m.lastSeen > STALE_MS) {
        r.members.delete(id);
        onMemberGone(r, id, now);
        changed = true;
      }
    }
    if (r.members.size === 0 && r.listeners.size === 0 && r.emptySince && now - r.emptySince > EMPTY_TTL_MS) {
      rooms.delete(r.code);
      continue;
    }
    if (changed) broadcast(r);
  }
}
// a finished phase rolls within a second even when nobody does anything
if (g.__nookSweep) clearInterval(g.__nookSweep);
g.__nookSweep = setInterval(sweep, 1_000);

/** For /admin: every live room, as its members see it. */
export function listRooms(): RoomSnapshot[] {
  return [...rooms.values()].map((r) => snapshot(r));
}

/** /admin closes a room: members are told (`closed`) and it's gone. */
export function closeRoom(code: string): boolean {
  const r = rooms.get(code);
  if (!r) return false;
  emit(r, { type: "closed" });
  r.listeners.clear();
  rooms.delete(code);
  return true;
}
