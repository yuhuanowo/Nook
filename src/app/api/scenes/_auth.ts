import { connection } from "next/server";
import { getUser } from "@/lib/auth/session";
import type { SceneFailure } from "@/lib/scenes/server";

/** The signed-in person for a scenes route, or the response to send instead. */
export async function sceneUser(): Promise<{ id: string } | Response> {
  await connection();
  if (!process.env.DATABASE_URL) return Response.json({ error: "no-database" }, { status: 503 });
  const user = await getUser().catch(() => null);
  return user ?? Response.json({ error: "unauthorized" }, { status: 401 });
}

export const failed = (f: SceneFailure) => Response.json({ error: f.code }, { status: f.status });

/** a scene id from the URL: the shape of a uuid, nothing else reaches the database */
export const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
