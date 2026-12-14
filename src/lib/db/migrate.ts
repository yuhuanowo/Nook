import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

/** why a connection failed, in words someone setting up a deployment can act on */
const HINTS: Record<string, string> = {
  ENOTFOUND: "host not found: the name is wrong, or web and the database are not on the same Docker network (on Dokploy use the Internal Host from the database service page)",
  EAI_AGAIN: "host not found (temporary DNS failure): check the host name, or that both services share a project/network",
  ECONNREFUSED: "the host is there but nothing listens on 5432: the database has not started yet, or the port is wrong",
  CONNECT_TIMEOUT: "connection timed out: the host is unreachable (different network, firewall, or wrong IP)",
  ETIMEDOUT: "connection timed out: the host is unreachable (different network, firewall, or wrong IP)",
  "28P01": "wrong user or password",
  "3D000": "the database does not exist: the name at the end of the URL must match the one you created",
  "28000": "this user may not connect to this database",
};

/** any number fixed for Nook: only one server applies migrations at a time */
const LOCK = 7_316_001;

/**
 * Bring the database up to date (drizzle/*.sql). Runs once when the server starts, so a deploy
 * needs no separate migration step. Never throws: the room works without a database (it's
 * local-first), so a failure is logged with the reason and the server starts anyway.
 */
export async function runMigrations(url = process.env.DATABASE_URL): Promise<boolean> {
  if (!url) {
    console.log("[db] DATABASE_URL is not set: accounts and sync are off, everything else works");
    return false;
  }
  let where = "(unparseable DATABASE_URL)";
  try {
    const u = new URL(url);
    where = `${u.hostname}:${u.port || 5432}/${u.pathname.slice(1)}`;
  } catch {
    console.error("[db] x DATABASE_URL is malformed, expected postgresql://user:password@host:5432/database (URL-encode @ : / in the password)");
    return false;
  }
  const sql = postgres(url, { max: 1, connect_timeout: 15, onnotice: () => {} });
  try {
    await sql`select pg_advisory_lock(${LOCK})`;
    await migrate(drizzle(sql), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from drizzle.__drizzle_migrations`;
    await sql`select pg_advisory_unlock(${LOCK})`;
    console.log(`[db] ok ${where} schema is up to date (${n} migrations)`);
    return true;
  } catch (e) {
    const err = e as { code?: string; errno?: string; message?: string };
    const code = err.code ?? err.errno ?? "";
    console.error(`[db] x ${where} migration failed${code ? ` (${code})` : ""}: ${HINTS[code] ?? err.message ?? String(e)}`);
    return false;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}
