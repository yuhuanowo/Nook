import { and, eq, getTableColumns, gt, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { getUser } from "@/lib/auth/session";
import { readJson } from "@/lib/http/body";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { parseSyncPush } from "@/lib/db/sync-core";
import type { SyncPull, SyncTable } from "@/lib/db/types";

const PULL_LIMIT = 5000;
/** a first sync of a long history is a few thousand rows; this is far above that and far below memory trouble */
const MAX_BYTES = 8 * 1024 * 1024;

type SyncPgTable = PgTable & {
  id: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  userId: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  updatedAt: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  serverSeq: any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const TABLES: Record<SyncTable, SyncPgTable> = {
  subjects: s.subjects,
  tasks: s.tasks,
  exams: s.exams,
  sessions: s.focusSessions,
  presets: s.presets,
};
const NAMES = Object.keys(TABLES) as SyncTable[];

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const read = await readJson(req, MAX_BYTES);
  if (read.tooLarge) return Response.json({ error: "too-large" }, { status: 413 });
  if (read.data === null) return Response.json({ error: "invalid json" }, { status: 400 });
  const parsed = parseSyncPush(read.data);
  if (!parsed.success) return Response.json({ error: "invalid payload", issues: parsed.error.issues }, { status: 400 });
  const { since, changes } = parsed.data;
  if (parsed.rejected.length) console.warn("[nook sync] left out rows that don't fit the schema", parsed.rejected.slice(0, 20));

  const db = getServerDb();
  const result = await db.transaction(async (tx) => {
    // Serialise syncs per user so server_seq order matches commit order.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}))`);

    // a device whose clock runs ahead would otherwise win every later edit from the others
    const latest = Date.now() + 60_000;
    for (const name of NAMES) {
      const incoming = (changes[name] ?? []) as unknown as Record<string, unknown>[];
      if (!incoming.length) continue;
      const table = TABLES[name];
      const cols = getTableColumns(table) as Record<string, { name: string }>;
      const keys = Object.keys(cols).filter((k) => k !== "serverSeq");
      // one row per id (the newest), so a single statement never touches a row twice
      const byId = new Map<string, Record<string, unknown>>();
      for (const row of incoming) {
        const values: Record<string, unknown> = { userId: user.id };
        for (const k of keys) if (k !== "userId" && k in row) values[k] = row[k];
        if (typeof values.updatedAt === "number") values.updatedAt = Math.min(values.updatedAt, latest);
        const had = byId.get(values.id as string);
        if (!had || (had.updatedAt as number) < (values.updatedAt as number)) byId.set(values.id as string, values);
      }
      // the whole batch in one statement (a first sync can be a thousand rows: no query per row)
      const set: Record<string, unknown> = { serverSeq: sql`nextval('sync_seq')` };
      for (const k of keys) if (k !== "id" && k !== "userId") set[k] = sql.raw(`excluded."${cols[k].name}"`);
      await tx
        .insert(table)
        .values([...byId.values()] as never)
        .onConflictDoUpdate({
          target: table.id,
          set: set as never,
          // LWW + never touch another user's row
          setWhere: and(eq(table.userId, user.id), sql`${table.updatedAt} < excluded.updated_at`),
        });
    }

    const out: SyncPull["changes"] = {};
    let maxSeq = since;
    let capSeq = Infinity; // lowest max-seq among truncated tables
    for (const name of NAMES) {
      const table = TABLES[name];
      const rows = (await tx
        .select()
        .from(table)
        .where(and(eq(table.userId, user.id), gt(table.serverSeq, since)))
        .orderBy(table.serverSeq)
        .limit(PULL_LIMIT)) as Record<string, unknown>[];
      if (!rows.length) continue;
      const last = rows[rows.length - 1].serverSeq as number;
      if (rows.length === PULL_LIMIT) capSeq = Math.min(capSeq, last);
      maxSeq = Math.max(maxSeq, last);
      (out as Record<string, unknown>)[name] = rows.map(({ serverSeq: _s, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
    }
    return { cursor: Math.min(maxSeq, capSeq), changes: out };
  });

  // If a table was truncated the cursor is the lowest truncated max-seq; extra rows
  // from other tables simply re-arrive next call (idempotent under LWW).
  const res: SyncPull = { cursor: result.cursor, changes: result.changes };
  return Response.json(res);
}
