import { createHmac, randomBytes } from "node:crypto";
import type { FeedItem, GroupRun, RoomAction, RoomEvent, RoomMember, RoomSnapshot } from "./protocol";

/**
 * In-memory room hub. One Next instance (Dokploy single container) holds every
 * live room; rooms are ephemeral and vanish a while after the last member
 * leaves. To scale out, swap `emit` for Postgres LISTEN/NOTIFY.
 */

const STALE_MS = 45_000; // a member who missed 3 heartbeats is gone
const EMPTY_TTL_MS = 10 * 60_000; // keep an empty room (its code, its scene) around briefly
const MAX_MEMBERS = 50;
const MAX_ROOMS = 2_000;
/** streams per room and in all: each holds a connection open */
const MAX_LISTENERS = 120;
const MAX_LISTENERS_ALL = 4_000;
/** 房間動態: the last few things that happened */
const FEED_MAX = 30;
/** one reaction per member every so often (a held key must not flood someone) */
const REACT_GAP_MS = 2_000;
/** a group focus's end and a member's countdown agree within this (network delay, a late join's rounding) */
const SAME_END_MS = 10_000;
/** a reload sends leave then join: back within this, it is the same visit (no "left" and "came in" in the feed) */
const BACK_SOON_MS = 15_000;
/** too close to a group's end to join it */
const JOIN_BEFORE_END_MS = 30_000;

type Listener = (e: RoomEvent) => void;

/** when a member last did each of the things others are told about: one person can't flood a room with them */
interface Limits {
  reactedAt?: number;
  cheeredAt?: number;
  renamedAt?: number;
  focusNotedAt?: number;
}
type Member = RoomMember & { lastSeen: number; session: string; limits: Limits };
const CHEER_GAP_MS = 2_000;
const RENAME_GAP_MS = 2_000;
// a focus begun goes into the feed at most once a minute per person (start, stop, start… would push everything else out)
const FOCUS_NOTE_GAP_MS = 60_000;
// heartbeats that change something reach everyone at most once a second per room; later ones in that second wait
const CAST_GAP_MS = 1_000;
// a start further back than this is not believed (a client saying it began in 1970 would report years in the feed)
const MAX_RUN_MS = 86_400_000;

/** The group run as the server keeps it: members by secret id; `onTrack` are those whose own countdown still ends with it. */
interface Group {
  id: string;
  by: string;
  byName: string;
  minutes: number;
  startedAt: number;
  endsAt: number;
  joined: Set<string>;
  onTrack: Set<string>;
}

interface Room {
  code: string;
  sceneId: string;
  hostId: string;
  members: Map<string, Member>;
  listeners: Set<Listener>;
  emptySince: number | null;
  group: Group | null;
  feed: FeedItem[];
  feedSeq: number;
  /** members who just left (their page's leave): kept briefly so a reload's re-join is the same visit */
  gone: Map<string, { m: Member; at: number }>;
  lastCast: number;
  castTimer: ReturnType<typeof setTimeout> | null;
}

const g = globalThis as unknown as { __nookRooms?: Map<string, Room>; __nookSweep?: ReturnType<typeof setInterval>; __nookHandleKey?: Buffer };
const rooms = (g.__nookRooms ??= new Map());

/*
 * A client's id is its secret: whoever has it can act as that member (and as the host). Others only ever see a handle,
 * a keyed hash of it that can't be turned back into the id.
 */
const handleKey = (g.__nookHandleKey ??= randomBytes(32));
const handleOf = (code: string, id: string) => createHmac("sha256", handleKey).update(`${code}\n${id}`).digest("base64url").slice(0, 16);

function snapshot(r: Room): RoomSnapshot {
  return {
    code: r.code,
    sceneId: r.sceneId,
    hostId: r.hostId ? handleOf(r.code, r.hostId) : "",
    members: [...r.members.values()].map(({ lastSeen: _l, session: _s, limits: _x, id, ...m }) => ({ ...m, id: handleOf(r.code, id) })),
    group: r.group ? groupView(r, r.group) : null,
    feed: r.feed,
    serverNow: Date.now(),
  };
}

function groupView(r: Room, g: Group): GroupRun {
  return { id: g.id, by: handleOf(r.code, g.by), byName: g.byName, minutes: g.minutes, startedAt: g.startedAt, endsAt: g.endsAt, joined: [...g.joined].map((id) => handleOf(r.code, id)) };
}

function note(r: Room, item: Omit<FeedItem, "id" | "at">, at = Date.now()) {
  r.feed.push({ ...item, id: ++r.feedSeq, at });
  // a leave is noted once it's clear they aren't coming straight back, with the time they left: keep the order by time
  r.feed.sort((a, b) => a.at - b.at || a.id - b.id);
  if (r.feed.length > FEED_MAX) r.feed.splice(0, r.feed.length - FEED_MAX);
}

/** The group run is over: tell the room who saw it through, and clear it. Returns whether there was one to end. */
function endGroup(r: Room, now: number): boolean {
  const g = r.group;
  if (!g || now < g.endsAt) return false;
  r.group = null;
  const done = [...g.onTrack].filter((id) => r.members.has(id));
  const names = done.map((id) => r.members.get(id)!.name);
  emit(r, { type: "group-done", minutes: g.minutes, names, handles: done.map((id) => handleOf(r.code, id)) });
  if (done.length) note(r, { kind: "group-done", name: g.byName, minutes: g.minutes, n: done.length }, g.endsAt);
  return true;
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
/** everyone gets the room as it is now (which also carries any heartbeat change still waiting in castSoon) */
function broadcast(r: Room) {
  r.lastCast = Date.now();
  if (r.castTimer) clearTimeout(r.castTimer);
  r.castTimer = null;
  emit(r, { type: "snapshot", room: snapshot(r) });
}

export function getRoom(code: string) {
  return rooms.get(code) ?? null;
}

export function ensureRoom(code: string, sceneId = "rainy-window") {
  let r = rooms.get(code);
  if (!r) {
    if (rooms.size >= MAX_ROOMS) throw new Error("rooms-full");
    r = { code, sceneId, hostId: "", members: new Map(), listeners: new Set(), emptySince: Date.now(), group: null, feed: [], feedSeq: 0, gone: new Map(), lastCast: 0, castTimer: null };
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
  r.listeners.add(l);
  l({ type: "snapshot", room: snapshot(r) });
  return () => void r.listeners.delete(l);
}

export function apply(code: string, a: RoomAction): { ok: true; handle?: string } | { ok: false; error: string } {
  const r = a.type === "join" ? ensureRoom(code, a.sceneId) : rooms.get(code);
  if (!r) return { ok: false, error: "no-room" };
  const now = Date.now();
  const me = r.members.get(a.id);

  switch (a.type) {
    case "join": {
      if (!me && r.members.size >= MAX_MEMBERS) return { ok: false, error: "room-full" };
      // back from a reload: the same visit, with their timer as it was
      const back = r.gone.get(a.id);
      r.gone.delete(a.id);
      const was = me ?? (back && now - back.at < BACK_SOON_MS ? back.m : undefined);
      r.members.set(a.id, {
        id: a.id,
        session: a.session,
        name: a.name,
        state: was?.state ?? "idle",
        mode: was?.mode ?? "pomodoro",
        since: was?.since ?? null,
        endsAt: was?.endsAt ?? null,
        subject: was?.subject ?? null,
        todayMs: was?.todayMs ?? 0,
        joinedAt: was?.joinedAt ?? now,
        lastSeen: now,
        // a reload doesn't reset the limits
        limits: was?.limits ?? {},
      });
      // the host stays host through a reload: their place is kept while they're among those just gone
      if (!r.hostId || (!r.members.has(r.hostId) && !r.gone.has(r.hostId))) r.hostId = a.id;
      r.emptySince = null;
      if (!was) note(r, { kind: "join", name: a.name }, now);
      broadcast(r);
      return { ok: true, handle: handleOf(r.code, a.id) };
    }
    case "heartbeat": {
      if (!me) return { ok: false, error: "not-member" };
      me.lastSeen = now;
      // their clock onto ours (a phone a minute fast still shows the right time on everyone's card); never in the
      // future for a start, never more than a day ahead for an end
      const skew = now - a.at;
      const since = a.since == null ? null : Math.max(now - MAX_RUN_MS, Math.min(now, a.since + skew));
      const endsAt = a.endsAt == null ? null : Math.min(now + 86_400_000, a.endsAt + skew);
      const same =
        me.state === a.state &&
        me.mode === a.mode &&
        Math.abs((me.since ?? 0) - (since ?? 0)) < 5_000 &&
        Math.abs((me.endsAt ?? 0) - (endsAt ?? 0)) < 5_000 &&
        me.subject?.name === a.subject?.name &&
        Math.abs(me.todayMs - a.todayMs) < 60_000;
      // the group run: still on track while their own countdown ends with it; stopping or pausing before the end drops
      // them from those who saw it through
      const g = r.group;
      if (g?.joined.has(a.id) && now < g.endsAt - SAME_END_MS) {
        if (a.state === "focus" && endsAt != null && Math.abs(endsAt - g.endsAt) < SAME_END_MS) g.onTrack.add(a.id);
        else g.onTrack.delete(a.id);
      }
      if (same) return { ok: true }; // nothing worth a broadcast
      // 房間動態: a focus begun (not one resumed from a pause), or one seen through: a countdown that reached its end
      // (then a break or nothing), or a stopwatch stopped after a minute or more. A pause is neither.
      if (a.state === "focus" && me.state !== "focus" && me.state !== "paused") {
        if (!me.limits.focusNotedAt || now - me.limits.focusNotedAt >= FOCUS_NOTE_GAP_MS) {
          me.limits.focusNotedAt = now;
          note(r, { kind: "focus", name: me.name, subject: a.subject?.name }, now);
        }
      } else if (me.state === "focus" && (a.state === "break" || a.state === "idle") && me.since != null) {
        const ran = me.mode === "stopwatch" ? (a.state === "idle" ? now - me.since : 0) : me.endsAt != null && me.endsAt <= now + 2_000 ? me.endsAt - me.since : 0;
        if (ran >= 60_000) note(r, { kind: "done", name: me.name, subject: me.subject?.name, minutes: Math.round(ran / 60_000) }, now);
      }
      Object.assign(me, { state: a.state, mode: a.mode, since, endsAt, subject: a.subject, todayMs: a.todayMs });
      castSoon(r, now);
      return { ok: true };
    }
    case "leave":
      // a leave from an older connection of this browser (sent on unmount, delivered after the re-join) is stale
      if (!me || me.session !== a.session) return { ok: true };
      r.members.delete(a.id);
      // noted by the sweep unless they're back soon (a reload is leave + join)
      r.gone.set(a.id, { m: me, at: now });
      // the host's place waits for them (the sweep hands it on if they don't come back)
      if (r.members.size === 0) r.emptySince = now;
      break;
    case "rename":
      if (!me) return { ok: false, error: "not-member" };
      if (me.limits.renamedAt && now - me.limits.renamedAt < RENAME_GAP_MS) return { ok: false, error: "too-fast" };
      me.limits.renamedAt = now;
      me.name = a.name;
      break;
    case "cheer":
      if (!me) return { ok: false, error: "not-member" };
      if (me.limits.cheeredAt && now - me.limits.cheeredAt < CHEER_GAP_MS) return { ok: false, error: "too-fast" };
      me.limits.cheeredAt = now;
      emit(r, { type: "cheer", from: handleOf(r.code, a.id), name: me.name });
      return { ok: true };
    case "react": {
      if (!me) return { ok: false, error: "not-member" };
      const to = [...r.members.keys()].find((id) => handleOf(r.code, id) === a.to);
      if (!to || to === a.id) return { ok: false, error: "no-member" };
      if (me.limits.reactedAt && now - me.limits.reactedAt < REACT_GAP_MS) return { ok: false, error: "too-fast" };
      me.limits.reactedAt = now;
      me.lastSeen = now;
      emit(r, { type: "react", from: handleOf(r.code, a.id), name: me.name, to: a.to, kind: a.kind });
      return { ok: true };
    }
    case "group-start": {
      if (!me) return { ok: false, error: "not-member" };
      endGroup(r, now);
      if (r.group) return { ok: false, error: "group-running" };
      const id = randomBytes(6).toString("base64url");
      r.group = { id, by: a.id, byName: me.name, minutes: a.minutes, startedAt: now, endsAt: now + a.minutes * 60_000, joined: new Set([a.id]), onTrack: new Set([a.id]) };
      note(r, { kind: "group-start", name: me.name, minutes: a.minutes }, now);
      break;
    }
    case "group-join": {
      if (!me) return { ok: false, error: "not-member" };
      endGroup(r, now);
      const g = r.group;
      if (!g || g.id !== a.group) return { ok: false, error: "no-group" };
      if (now > g.endsAt - JOIN_BEFORE_END_MS) return { ok: false, error: "too-late" };
      g.joined.add(a.id);
      g.onTrack.add(a.id);
      break;
    }
    case "scene":
      if (!me) return { ok: false, error: "not-member" };
      // the host sets the room's place; members may look elsewhere on their own screen
      if (a.id !== r.hostId) return { ok: false, error: "host-only" };
      r.sceneId = a.sceneId;
      break;
  }
  if (me) me.lastSeen = now;
  broadcast(r);
  return { ok: true };
}

/** a heartbeat's change, sent now or (if the room was just told something) a moment later, together with any others */
function castSoon(r: Room, now: number) {
  if (r.castTimer) return;
  const wait = r.lastCast + CAST_GAP_MS - now;
  if (wait <= 0) return broadcast(r);
  r.castTimer = setTimeout(() => {
    r.castTimer = null;
    if (rooms.get(r.code) === r) broadcast(r);
  }, wait);
}

function onMemberGone(r: Room, id: string, now: number) {
  if (r.hostId === id) r.hostId = r.members.keys().next().value ?? "";
  if (r.members.size === 0) r.emptySince = now;
}

/** Drop stale members, forget long-empty rooms. */
export function sweep() {
  const now = Date.now();
  for (const r of rooms.values()) {
    let changed = false;
    for (const [id, m] of r.members) {
      if (now - m.lastSeen > STALE_MS) {
        r.members.delete(id);
        note(r, { kind: "leave", name: m.name }, now);
        onMemberGone(r, id, now);
        changed = true;
      }
    }
    if (endGroup(r, now)) changed = true;
    for (const [id, g] of r.gone)
      if (now - g.at >= BACK_SOON_MS) {
        r.gone.delete(id);
        note(r, { kind: "leave", name: g.m.name }, g.at);
        onMemberGone(r, id, now);
        changed = true;
      }
    if (r.members.size === 0 && r.listeners.size === 0 && r.emptySince && now - r.emptySince > EMPTY_TTL_MS) {
      rooms.delete(r.code);
      continue;
    }
    if (changed) broadcast(r);
  }
}
// someone whose page went quiet (a sleeping laptop) leaves the room within a few seconds of the limit
if (g.__nookSweep) clearInterval(g.__nookSweep);
g.__nookSweep = setInterval(sweep, 5_000);

/** For /admin: every live room, as its members see it. */
export function listRooms(): RoomSnapshot[] {
  return [...rooms.values()].map((r) => snapshot(r));
}

/** /admin closes a room: members are told (`closed`) and it's gone. */
export function closeRoom(code: string): boolean {
  const r = rooms.get(code);
  if (!r) return false;
  emit(r, { type: "closed" });
  if (r.castTimer) clearTimeout(r.castTimer);
  r.listeners.clear();
  rooms.delete(code);
  return true;
}
