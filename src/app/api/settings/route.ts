import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { getServerDb } from "@/lib/db/server";
import { userSettings } from "@/lib/db/schema";
import { jsonOr } from "@/lib/http/body";

/**
 * Small per-account settings that should follow you between devices (not the
 * synced tables — those go through /api/sync). Only known keys are accepted.
 */
const Patch = z
  .object({
    // a Spotify app's Client ID is public (it's in every authorize URL); the tokens never come here
    spotifyClientId: z
      .string()
      .regex(/^[0-9a-f]{32}$/i)
      .nullable(),
  })
  .partial();

async function read(userId: string) {
  const [row] = await getServerDb().select().from(userSettings).where(eq(userSettings.userId, userId));
  return row?.json ?? {};
}

export async function GET() {
  await connection(); // per request, never the build-time answer
  if (!process.env.DATABASE_URL) return Response.json({});
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await read(user.id));
}

export async function PATCH(req: Request) {
  if (!process.env.DATABASE_URL) return Response.json({ error: "disabled" }, { status: 503 });
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = Patch.safeParse(await jsonOr(req, null));
  if (!body.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const next: Record<string, unknown> = { ...(await read(user.id)) };
  for (const [k, v] of Object.entries(body.data)) {
    if (v === null) delete next[k];
    else next[k] = v;
  }
  await getServerDb()
    .insert(userSettings)
    .values({ userId: user.id, json: next })
    .onConflictDoUpdate({ target: userSettings.userId, set: { json: next } });
  return Response.json(next);
}
