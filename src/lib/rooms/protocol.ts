import { z } from "zod";

/** Room codes: 6 chars, no look-alikes (0/O, 1/I/L). */
const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const RoomCode = z.string().regex(new RegExp(`^[${CODE_ALPHABET}]{6}$`));

export const Phase = z.enum(["focus", "short", "long"]);
export type Phase = z.infer<typeof Phase>;

export const MemberState = z.enum(["focus", "break", "idle"]);
export type MemberState = z.infer<typeof MemberState>;

const ClientId = z.string().regex(/^[a-zA-Z0-9_-]{8,40}$/);
const DisplayName = z.string().trim().min(1).max(24);

export interface RoomTimer {
  phase: Phase;
  status: "idle" | "running" | "paused";
  endsAt: number | null;
  remainingMs: number;
  minutes: Record<Phase, number>;
  round: number;
}

export interface RoomMember {
  /** a public handle for this person in this room (never their secret client id, which is what acts for them) */
  id: string;
  name: string;
  state: MemberState;
  /** focused ms in this room today (client-reported, clamped) */
  focusedMs: number;
  joinedAt: number;
}

export interface RoomSnapshot {
  code: string;
  sceneId: string;
  /** the host's public handle (same kind as RoomMember.id) */
  hostId: string;
  members: RoomMember[];
  timer: RoomTimer;
  serverNow: number;
}

/** Server → client (SSE `data:` JSON). */
export type RoomEvent =
  | { type: "snapshot"; room: RoomSnapshot }
  /** `from` is the sender's public handle */
  | { type: "cheer"; from: string; name: string }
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
    // the first person in sets the room's lengths from their own timer settings
    minutes: z.object({ focus: z.number().min(0.1).max(180), short: z.number().min(0.1).max(60), long: z.number().min(0.1).max(90) }).optional(),
  }),
  z.object({ type: z.literal("heartbeat"), id: ClientId, state: MemberState, focusedMs: z.number().int().min(0).max(86_400_000) }),
  z.object({ type: z.literal("leave"), id: ClientId, session: Session }),
  z.object({ type: z.literal("rename"), id: ClientId, name: DisplayName }),
  z.object({ type: z.literal("timer"), id: ClientId, op: z.enum(["start", "pause", "reset", "skip"]) }),
  z.object({ type: z.literal("phase"), id: ClientId, phase: Phase }),
  z.object({ type: z.literal("scene"), id: ClientId, sceneId: z.string().max(40) }),
  z.object({ type: z.literal("cheer"), id: ClientId }),
]);
export type RoomAction = z.infer<typeof RoomAction>;

export function newRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
