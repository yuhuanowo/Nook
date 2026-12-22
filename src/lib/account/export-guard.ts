import { randomBytes } from "node:crypto";
import { rateLimit } from "@/lib/rate-limit";

/*
 * Who may download what, and how often. One export at a time per person (it reads a lot), a few per hour, and the
 * archive itself is fetched with a one-use ticket so that the browser downloads it straight to disk (a plain
 * navigation) while errors are still answered as JSON by the request that asks for the ticket.
 * Held in memory: per server process, like the other limits.
 */

const TICKET_MS = 2 * 60_000;
/** an export that never reported back (a crashed connection) frees its place after this long */
const STALE_MS = 30 * 60_000;

const running = new Map<string, number>();
const tickets = new Map<string, { userId: string; at: number }>();
export const exportRate = rateLimit(3, 3_600_000);

export const isRunning = (userId: string, now = Date.now()) => now - (running.get(userId) ?? -Infinity) < STALE_MS;

/** Takes the place of the person's one running export; false when there already is one. Call `done` when the stream closes. */
export function begin(userId: string, now = Date.now()): (() => void) | null {
  if (isRunning(userId, now)) return null;
  running.set(userId, now);
  return () => {
    if (running.get(userId) === now) running.delete(userId);
  };
}

export function issueTicket(userId: string, now = Date.now()): string {
  for (const [k, v] of tickets) if (now - v.at > TICKET_MS) tickets.delete(k);
  const t = randomBytes(24).toString("base64url");
  tickets.set(t, { userId, at: now });
  return t;
}

/** Spends a ticket: true only for the person it was issued to, once, within two minutes. */
export function spendTicket(ticket: string, userId: string, now = Date.now()): boolean {
  const t = tickets.get(ticket);
  if (!t) return false;
  tickets.delete(ticket);
  return t.userId === userId && now - t.at <= TICKET_MS;
}
