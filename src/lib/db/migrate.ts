import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

/** why a connection failed, in words someone setting up Dokploy can act on */
const HINTS: Record<string, string> = {
  ENOTFOUND: "找不到這台主機：主機名稱打錯，或 web 跟資料庫不在同一個 Docker 網路（Dokploy 上用資料庫服務頁面寫的 Internal Host）",
  EAI_AGAIN: "找不到這台主機（DNS 暫時失敗）：確認主機名稱，或兩個服務在同一個專案／網路",
  ECONNREFUSED: "主機在，但 5432 沒有在聽：資料庫還沒啟動，或 port 不對",
  CONNECT_TIMEOUT: "連線逾時：主機連不到（不同網路、防火牆，或 IP 不對）",
  ETIMEDOUT: "連線逾時：主機連不到（不同網路、防火牆，或 IP 不對）",
  "28P01": "帳號或密碼錯誤",
  "3D000": "資料庫不存在：URL 最後的資料庫名稱要跟建立的一樣",
  "28000": "這個使用者不能連這個資料庫",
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
    console.log("[db] 沒有設定 DATABASE_URL：帳號與同步停用，其他功能照常");
    return false;
  }
  let where = "(看不懂的 DATABASE_URL)";
  try {
    const u = new URL(url);
    where = `${u.hostname}:${u.port || 5432}/${u.pathname.slice(1)}`;
  } catch {
    console.error("[db] ✗ DATABASE_URL 格式不對，應該像 postgresql://使用者:密碼@主機:5432/資料庫（密碼裡有 @ : / 等符號要先 URL 編碼）");
    return false;
  }
  const sql = postgres(url, { max: 1, connect_timeout: 15, onnotice: () => {} });
  try {
    await sql`select pg_advisory_lock(${LOCK})`;
    await migrate(drizzle(sql), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from drizzle.__drizzle_migrations`;
    await sql`select pg_advisory_unlock(${LOCK})`;
    console.log(`[db] ✓ ${where} 資料表已是最新（共 ${n} 次變更）`);
    return true;
  } catch (e) {
    const err = e as { code?: string; errno?: string; message?: string };
    const code = err.code ?? err.errno ?? "";
    console.error(`[db] ✗ ${where} 資料表更新失敗${code ? `（${code}）` : ""}：${HINTS[code] ?? err.message ?? String(e)}`);
    return false;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}
