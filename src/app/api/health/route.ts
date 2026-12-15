import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getServerDb } from "@/lib/db/server";

/**
 * Liveness and readiness for the container's HEALTHCHECK and an uptime monitor: 200 when the server answers and
 * the database (if one is configured) does too, 503 when the database can't be reached in two seconds. Says
 * nothing about the deployment beyond that.
 */
export async function GET() {
  await connection();
  const headers = { "cache-control": "no-store" };
  if (!process.env.DATABASE_URL) return Response.json({ ok: true, database: "none" }, { headers });
  const reached = await Promise.race([
    getServerDb()
      .execute(sql`select 1`)
      .then(() => true)
      .catch(() => false),
    new Promise<boolean>((r) => setTimeout(() => r(false), 2000)),
  ]);
  return Response.json({ ok: reached, database: reached ? "up" : "down" }, { status: reached ? 200 : 503, headers });
}
