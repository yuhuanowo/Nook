import { and, eq, sql } from "drizzle-orm";
import { connection } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { readJson } from "@/lib/http/body";
import { getServerDb } from "@/lib/db/server";
import { userState } from "@/lib/db/schema";
import { STATE_KEYS } from "@/lib/db/state-keys";

/**
 * The room's own state for the signed-in account (see `user_state`): GET everything, or POST
 * changed entries `{ changes: { [key]: { at, value } } }` and get everything back. An entry
 * replaces the stored one only when its `at` is newer (last writer wins per store).
 */
const Entry = z.object({ at: z.number().finite().min(0), value: z.unknown() });
// partialRecord: a push carries only the stores that changed (z.record over an enum wants every key)
const Push = z.object({ changes: z.partialRecord(z.enum(STATE_KEYS), Entry) });
const MAX_BYTES = 512 * 1024;

async function all(userId: string) {
  const rows = await getServerDb().select().from(userState).where(eq(userState.userId, userId));
  return Object.fromEntries(rows.map((r) => [r.key, { at: r.at, value: r.value }]));
}

const disabled = () => Response.json({ error: "disabled" }, { status: 503 });

export async function GET() {
  await connection();
  if (!process.env.DATABASE_URL) return disabled();
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ state: await all(user.id) });
}

export async function POST(req: Request) {
  if (!process.env.DATABASE_URL) return disabled();
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const read = await readJson(req, MAX_BYTES);
  if (read.tooLarge) return Response.json({ error: "too-large" }, { status: 413 });
  if (read.data === null) return Response.json({ error: "invalid json" }, { status: 400 });
  const parsed = Push.safeParse(read.data);
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const db = getServerDb();
  // a device whose clock runs ahead would otherwise win every later edit from the others
  const latest = Date.now() + 60_000;
  for (const [key, raw] of Object.entries(parsed.data.changes)) {
    if (!raw || raw.value === undefined) continue;
    const e = { ...raw, at: Math.min(raw.at, latest) };
    await db
      .insert(userState)
      .values({ userId: user.id, key, at: e.at, value: e.value as object })
      .onConflictDoUpdate({
        target: [userState.userId, userState.key],
        set: { at: e.at, value: e.value as object },
        setWhere: and(eq(userState.userId, user.id), sql`${userState.at} < excluded.at`),
      });
  }
  return Response.json({ state: await all(user.id) });
}
