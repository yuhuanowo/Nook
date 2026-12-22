import { z } from "zod";

/** Room codes: 6 chars, no look-alikes (0/O, 1/I/L). */
const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const RoomCode = z.string().regex(new RegExp(`^[${CODE_ALPHABET}]{6}$`));

export const Phase = z.enum(["focus", "short", "long"]);
export type Phase = z.infer<typeof Phase>;

export const MemberState = z.enum(["focus", "break", "paused", "idle"]);
export type MemberState = z.infer<typeof MemberState>;

const ClientId = z.string().regex(/^[a-zA-Z0-9_-]{8,40}$/);
const DisplayName = z.string().trim().min(1).max(24);

/** What a member is studying, when they let the room see it. */
const SharedSubject = z.object({ name: z.string().trim().min(1).max(30), color: z.string().max(20).optional() });

export interface RoomMember {
  /** a public handle for this person in this room (never their secret client id, which is what acts for them) */
  id: string;
  name: string;
  /** their own timer: everyone in a room runs their own (YPT) */
  state: MemberState;
  mode: "pomodoro" | "stopwatch";
  /** when the current stretch (focus or break) began, server time, with its pauses taken out (now − since is the
   *  time it has run); null when idle */
  since: number | null;
  /** a countdown's end, server time; null for a stopwatch, a pause or idle */
  endsAt: number | null;
  /** what they're studying (only if they share it) */
  subject: z.infer<typeof SharedSubject> | null;
  /** their focus today, every room and alone (client-reported, clamped) */
  todayMs: number;
  joinedAt: number;
}

/** 一起開始: one member asks the room to focus together; whoever joins runs a focus that ends at the same moment. */
export interface GroupRun {
  id: string;
  /** who started it (public handle) and their name */
  by: string;
  byName: string;
  minutes: number;
  startedAt: number;
  /** server time */
  endsAt: number;
  /** public handles of everyone who joined */
  joined: string[];
}

export const REACTIONS = ["cheer", "pat", "rest", "fire"] as const;
export type Reaction = (typeof REACTIONS)[number];

/** What happened in the room lately, newest last (房間動態). */
export interface FeedItem {
  id: number;
  at: number;
  kind: "join" | "leave" | "focus" | "done" | "group-start" | "group-done";
  name: string;
  subject?: string;
  minutes?: number;
  /** group-done: how many finished together */
  n?: number;
}

export interface RoomSnapshot {
  code: string;
  sceneId: string;
  /** the host's public handle (same kind as RoomMember.id) */
  hostId: string;
  members: RoomMember[];
  group: GroupRun | null;
  feed: FeedItem[];
  serverNow: number;
}

/** Server → client (SSE `data:` JSON). */
export type RoomEvent =
  | { type: "snapshot"; room: RoomSnapshot }
  /** `from` is the sender's public handle */
  | { type: "cheer"; from: string; name: string }
  /** one member to another (`to` is the receiver's public handle) */
  | { type: "react"; from: string; name: string; to: string; kind: Reaction }
  /** a group focus reached its end: who stayed with it to the end */
  | { type: "group-done"; minutes: number; names: string[]; handles: string[] }
  | { type: "closed" };

/** Client → server (POST body). */
const Session = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);

export const RoomAction = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join"),
    id: ClientId,
    /** this connection: a later leave only counts if it carries the same one (a remount's leave can land after its re-join) */
    session: Session,
    name: DisplayName,
    sceneId: z.string().max(40).optional(),
  }),
  z.object({
    type: z.literal("heartbeat"),
    id: ClientId,
    state: MemberState,
    mode: z.enum(["pomodoro", "stopwatch"]),
    /** the sender's clock now, so `since` and `endsAt` can be put on the server's */
    at: z.number().int().positive(),
    since: z.number().int().positive().nullable(),
    endsAt: z.number().int().positive().nullable(),
    subject: SharedSubject.nullable(),
    todayMs: z.number().int().min(0).max(86_400_000),
  }),
  z.object({ type: z.literal("leave"), id: ClientId, session: Session }),
  z.object({ type: z.literal("rename"), id: ClientId, name: DisplayName }),
  z.object({ type: z.literal("scene"), id: ClientId, sceneId: z.string().max(40) }),
  z.object({ type: z.literal("cheer"), id: ClientId }),
  z.object({ type: z.literal("group-start"), id: ClientId, minutes: z.number().int().min(5).max(90) }),
  z.object({ type: z.literal("group-join"), id: ClientId, group: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/) }),
  z.object({ type: z.literal("react"), id: ClientId, to: z.string().regex(/^[A-Za-z0-9_-]{16}$/), kind: z.enum(REACTIONS) }),
]);
export type RoomAction = z.infer<typeof RoomAction>;

export function newRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
