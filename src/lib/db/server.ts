import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

const g = globalThis as unknown as { __nookDb?: Db };

/** Lazy singleton; throws only when first used without DATABASE_URL. */
export function getServerDb(): Db {
  if (g.__nookDb) return g.__nookDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  g.__nookDb = drizzle(postgres(url, { max: 10 }), { schema });
  return g.__nookDb;
}
